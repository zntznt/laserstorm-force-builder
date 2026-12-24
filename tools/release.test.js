// Proves that the release workflow packages the current app, without releasing.
//
//   node --test tools/release.test.js
//
// Runs the workflow's own steps, read from release.yml, in a throwaway repository
// whose "origin" is a local folder, with a stand-in for gh that only records what
// it was asked to do. The workflows are read strictly: a step, trigger, permission
// or option that isn't expected below fails the test before anything runs, so a
// change there has to be made here too.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ASSET = 'laserstorm-force-builder.html';   // what people download

// Splits a workflow into its text before the jobs and, per job, its options and
// steps. Throws on anything it can't model, instead of skipping it.
function parse(file) {
  const [before, jobs] = read(file).split(/^jobs:\n/m);
  return { before: before.trim(), jobs: Object.fromEntries(jobs.split(/^  (?=\w)/m).filter(Boolean).map(job => {
    const [options, list] = job.split(/^    steps:\n/m);
    return [options.split(':')[0], { options: options.split('\n').slice(1).map(l => l.trim()).filter(Boolean), steps: list.split(/^      - /m).slice(1).map(text => {
      const step = { env: {}, with: {} };
      let key;
      for (const line of ('        ' + text).split('\n')) {
        const top = line.match(/^ {8}(\w[\w-]*):(?: (.*))?$/), sub = line.match(/^ {10}(.*)$/);
        if (top) {
          key = top[1];
          if (!['name', 'id', 'env', 'with', 'run', 'uses'].includes(key)) throw new Error(`${file}: unexpected "${key}:" in a step`);
          if (key === 'run' && /^[|>]/.test(top[2]) && top[2] !== '|') throw new Error(`${file}: unexpected "run: ${top[2]}"`);
          if (key !== 'env' && key !== 'with') step[key] = key === 'run' && top[2] === '|' ? '' : top[2];
        } else if (sub && (key === 'env' || key === 'with')) { const m = sub[1].match(/^([\w-]+): (.+)$/); step[key][m[1]] = m[2]; }
        else if (key === 'run' && (sub || !line.trim())) step.run += (sub ? sub[1] : '') + '\n';
        else if (line.trim() && !line.trim().startsWith('#')) throw new Error(`${file}: can't read "${line}"`);
      }
      return step;
    }) }];
  })) };
}
const outline = job => job.steps.map(s => s.uses || s.name);
// Only on main: a release always takes the app from there, so a request on another
// branch would publish the old app under the new version
const PUSH = /\n  push:\n    branches: \[main\]\n    paths:\n      - "\.github\/release-request\.json"\n/;
const RELEASE = '.github/workflows/release.yml', TESTS = '.github/workflows/test.yml';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-proof-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...a], { cwd: path.join(dir, 'work'), stdio: 'pipe' });
  fs.mkdirSync(path.join(dir, 'work')); fs.mkdirSync(path.join(dir, 'bin'));
  for (const f of execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean)) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    fs.mkdirSync(path.dirname(path.join(dir, 'work', f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(dir, 'work', f));
  }
  git('init', '-q'); git('add', '-A', '-f'); git('commit', '-qm', 'app');
  git('clone', '-q', '--bare', '.', path.join(dir, 'origin.git'));
  git('remote', 'add', 'origin', path.join(dir, 'origin.git'));
  fs.writeFileSync(path.join(dir, 'bin', 'gh'), `#!/bin/bash
printf '%s\\n' "$*" >> "${dir}/gh.log"
[ "$1 $2" = "release view" ] && exit "\${RELEASE_EXISTS:-1}"
[ "$1 $2" = "release create" ] && cp "$4" "${dir}/published"
exit 0
`, { mode: 0o755 });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

// Runs the job like GitHub does: bash -e, stopping at the first failure.
// skipTests leaves out the slow step where a check isn't about it.
function release({ inputs = {}, exists = false, skipTests = false } = {}) {
  const out = path.join(dir, 'output');
  fs.writeFileSync(out, '');
  const outputs = {};   // by step id
  for (const step of parse(RELEASE).jobs.release.steps) {
    if (step.uses) continue;
    if (skipTests && step.name.startsWith('Test ')) continue;
    const env = { PATH: path.join(dir, 'bin') + ':' + process.env.PATH, HOME: dir, GITHUB_OUTPUT: out, GITHUB_REPOSITORY: 'example/invalid', RELEASE_EXISTS: exists ? '0' : '1' };
    for (const [k, v] of Object.entries(step.env)) {
      env[k] = v.replace(/\$\{\{ inputs\.(\w+) \}\}/g, (_, n) => inputs[n] ?? '').replace(/\$\{\{ steps\.(\w+)\.outputs\.(\w+) \}\}/g, (_, id, n) => outputs[id][n]).replace(/\$\{\{ github\.token \}\}/, 'none');
      assert.doesNotMatch(env[k], /\$\{\{/, `unknown expression in ${step.name}`);
    }
    const r = spawnSync('bash', ['-e', '-c', step.run.replaceAll('/tmp/', dir + '/')], { cwd: path.join(dir, 'work'), env, encoding: 'utf8' });
    if (r.status) return { failed: step.name, error: r.stderr || r.stdout };
    if (step.id) outputs[step.id] = Object.fromEntries(fs.readFileSync(out, 'utf8').trim().split('\n').map(l => l.split(/=(.*)/s).slice(0, 2)));
  }
  return { published: fs.existsSync(path.join(dir, 'published')) ? fs.readFileSync(path.join(dir, 'published')) : null, notes: fs.readFileSync(path.join(dir, 'notes.md'), 'utf8') };
}
const ghCalls = () => fs.existsSync(path.join(dir, 'gh.log')) ? fs.readFileSync(path.join(dir, 'gh.log'), 'utf8').trim().split('\n') : [];

test('a release publishes the current app, byte for byte, under its download name', () => {
  const r = release();
  assert.equal(r.failed, undefined, r.error);
  assert.ok(r.published.equals(fs.readFileSync(path.join(ROOT, 'index.html'))));
  const request = JSON.parse(read('.github/release-request.json'));
  const call = ghCalls().at(-1);
  assert.ok(call.startsWith(`release create ${request.tag} ${ASSET} `), call);
  const main = execFileSync('git', ['rev-parse', 'main'], { cwd: path.join(dir, 'origin.git'), encoding: 'utf8' }).trim();
  assert.ok(call.includes(`--target ${main} `) && call.includes(`--title ${request.title}`), call);   // the tag names the commit the file came from
  assert.ok(r.notes.includes(ASSET), 'the notes name another file than the one attached');
});
test('a release started by hand uses the tag, title and notes that were typed in', () => {
  const r = release({ inputs: { tag: 'v9.9.9', title: 'Nine', notes: 'Hello' }, skipTests: true });
  assert.equal(r.failed, undefined, r.error);
  assert.match(ghCalls().at(-1), /^release create v9\.9\.9 .*--title Nine /);
  assert.equal(r.notes, 'Hello');
});
test('an existing release is left alone', () => {
  const r = release({ exists: true, skipTests: true });
  assert.equal(r.failed, undefined, r.error);
  assert.equal(r.published, null);
  assert.equal(ghCalls().filter(c => c.startsWith('release create')).length, 0);
});
test('nothing is published when the app is missing or fails its own tests', () => {
  const work = path.join(dir, 'work'), git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: work, stdio: 'pipe' });
  const app = fs.readFileSync(path.join(work, 'index.html'), 'utf8');
  const broken = app.replace('function roundToFive(', 'function gone(').replace('function _cleanBundle(raw){', 'function _cleanBundle(raw){ return raw;');
  assert.notEqual(broken, app);
  fs.writeFileSync(path.join(work, 'index.html'), broken);
  git('commit', '-qam', 'broken'); git('push', '-q', 'origin', 'HEAD:main');
  assert.match(release().failed ?? 'a broken app was released', /^Test /);
  git('mv', 'index.html', 'elsewhere.html'); git('commit', '-qm', 'moved'); git('push', '-q', 'origin', 'HEAD:main');
  assert.match(release().failed ?? 'a missing app was released', /^Fetch /);
  assert.equal(ghCalls().filter(c => c.startsWith('release create')).length, 0);
});

test('a release request without a proper tag or with a broken title stops before publishing', () => {
  for (const request of ['{"title":"X"}', '{"tag":"","title":"X"}', '{"tag":"latest"}', '{"tag":"v1.1.0","title":"A\\ntag=v6.6.6"}']) {
    fs.writeFileSync(path.join(dir, 'work/.github/release-request.json'), request);
    assert.match(release({ skipTests: true }).failed ?? `published ${ghCalls().at(-1)}`, /^Resolve /, request);
  }
  assert.equal(ghCalls().length, 0);
});

test('the release workflow has exactly the expected steps, trigger and rights', () => {
  const { before, jobs } = parse(RELEASE);
  assert.deepEqual(Object.keys(jobs), ['release']);
  assert.deepEqual(jobs.release.options, ['runs-on: ubuntu-latest']);
  assert.deepEqual(outline(jobs.release), ['actions/checkout@v4', 'actions/setup-node@v4', 'Resolve release parameters', 'Fetch app file from main', 'Test the file that will be released', 'Create release']);
  assert.ok(before.endsWith('permissions:\n  contents: write'), before);
  assert.match(before, PUSH);
});
test('the test workflow runs every test file and compares the points, and nothing can hide a failure', () => {
  const { before, jobs } = parse(TESTS);
  assert.equal(before, 'name: Tests\n\non:\n  pull_request:\n  push:\n    branches: [main]\n  workflow_dispatch:\n\npermissions:\n  contents: read');
  assert.deepEqual(Object.values(jobs).map(j => j.options), [['runs-on: ubuntu-latest', 'timeout-minutes: 10'], ['runs-on: ubuntu-latest', 'timeout-minutes: 15']]);
  assert.deepEqual(Object.values(jobs).map(outline), [
    ['actions/checkout@v4', 'actions/setup-node@v4', 'Data, imports and release packaging'],
    ['actions/checkout@v4', 'actions/setup-node@v4', 'Install Playwright', 'Pages, keyboard, accessibility and first use', 'Points are unchanged']]);
  const runs = Object.values(jobs).flatMap(j => j.steps).map(s => s.run || '').join('\n');
  for (const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'))) assert.ok(runs.includes('tools/' + f), `${f} never runs in CI`);
  assert.match(runs, /node tools\/golden_master\.js points\.json\ndiff tools\/points_baseline\.json points\.json\n/);
  assert.doesNotMatch(runs, /\|\||;|&|set \+e|secrets|\bgh\b/);
});
test('docs and tools only point at app files that exist', () => {
  const wrong = [];
  for (const f of execFileSync('git', ['ls-files', '*.md', '*.py', '*.js', '*.yml'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')) {
    if (f.startsWith('docs/review/') || f === 'tools/release.test.js') continue;
    for (const [, name] of read(f).matchAll(/\b([\w-]*(?:army-builder|force-builder|index)[\w-]*\.html)\b/g))
      if (!fs.existsSync(path.join(ROOT, name)) && !(name === ASSET && (f.startsWith('.github/') || f === 'CLAUDE.md'))) wrong.push(`${f}: ${name}`);
  }
  assert.deepEqual([...new Set(wrong)], []);
});
