// Proves that the release workflow packages the current app, without releasing.
//
//   node --test tools/release.test.js
//
// Runs the workflow's own steps, read from release.yml, in a throwaway repository
// whose "origin" is a local folder, with a stand-in for gh that only records what
// it was asked to do. Nothing here can reach GitHub.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ASSET = 'laserstorm-force-builder.html';   // what people download

// The "run: |" blocks of a workflow, with their env, in order.
function steps(file) {
  return read(file).split(/^      - /m).slice(1).map(text => {
    const block = text.match(/^        run: \|\n((?:          .*\n|\n)*)/m), line = text.match(/^        run: (?!\|)(.+)$/m);
    return { name: text.match(/^name: (.+)$/m)?.[1], run: block ? block[1].replace(/^ {10}/gm, '') : line?.[1],
      env: Object.fromEntries([...(text.match(/^        env:\n((?:          .*\n)*)/m)?.[1] || '').matchAll(/^ +(\w+): (.*)$/gm)].map(m => [m[1], m[2]])) };
  }).filter(s => s.run);
}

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
  const outputs = () => Object.fromEntries(fs.readFileSync(out, 'utf8').trim().split('\n').map(l => l.split(/=(.*)/s).slice(0, 2)));
  for (const step of steps('.github/workflows/release.yml')) {
    if (skipTests && step.name.startsWith('Test ')) continue;
    const env = { PATH: path.join(dir, 'bin') + ':' + process.env.PATH, HOME: dir, GITHUB_OUTPUT: out, GITHUB_REPOSITORY: 'example/invalid', RELEASE_EXISTS: exists ? '0' : '1' };
    for (const [k, v] of Object.entries(step.env)) {
      env[k] = v.replace(/\$\{\{ inputs\.(\w+) \}\}/g, (_, n) => inputs[n] ?? '').replace(/\$\{\{ steps\.params\.outputs\.(\w+) \}\}/g, (_, n) => outputs()[n]).replace(/\$\{\{ github\.token \}\}/, 'none');
      assert.doesNotMatch(env[k], /\$\{\{/, `unknown expression in ${step.name}`);
    }
    const r = spawnSync('bash', ['-e', '-c', step.run.replaceAll('/tmp/', dir + '/')], { cwd: path.join(dir, 'work'), env, encoding: 'utf8' });
    if (r.status) return { failed: step.name, error: r.stderr || r.stdout };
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
  assert.ok(call.includes('--target main') && call.includes(`--title ${request.title}`), call);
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

test('the test workflow runs every test file, and the points check', () => {
  const runs = steps('.github/workflows/test.yml').map(s => s.run).join('\n');
  for (const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'))) assert.ok(runs.includes('tools/' + f), `${f} never runs in CI`);
  assert.match(runs, /golden_master\.js/);
  assert.doesNotMatch(read('.github/workflows/test.yml'), /contents: write|secrets\.|gh release/);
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
