// Compares the points of your own lists between the published version and this one.
//
//   node tools/compare_backup.js <full backup .json> [<the other index.html>]
//
// Without the second file it uses origin/main, as last fetched. Needs no browser.
// Reads the backup only: nothing is sent, saved or changed. Exit code 1: something differs.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const here = path.join(__dirname, '..');

const LISTS = { customUnits: ['unit', 'units'], taskForces: ['task force', 'task forces'], armies: ['army', 'armies'], expeditionaryForces: ['force', 'forces'] };
// Opens the lists the way an update does: from the browser's storage, not by importing.
function points(html, data) {
  process.env.APP_HTML = html;
  delete require.cache[require.resolve('./test_app.js')];
  const { KEY, boot } = require('./test_app.js');
  const app = boot({ [KEY]: JSON.stringify(data) });
  return JSON.parse(app.run(`JSON.stringify({
    customUnits: state.customUnits.map(u=>{ const {breakdown, ...c} = calcPoints(u); return [u.id, u.name, c]; }),
    taskForces: state.taskForces.map(t=>[t.id, t.name, { points: tfPoints(t) }]),
    armies: state.armies.map(a=>[a.id, a.name, { points: armyPoints(a), deployed: armyDeployedPoints(a) }]),
    expeditionaryForces: state.expeditionaryForces.map(f=>[f.id, f.name, { points: forcePoolPoints(f) }]) })`));
}
function compare(oldHtml, newHtml, backup) {
  if (backup?.app !== 'laserstorm-army-builder' || backup.kind !== 'full') throw new Error('That is not a full backup from the Data page.');
  const [was, now] = [oldHtml, newHtml].map(html => points(html, backup.data));
  const count = {}, differences = [];
  for (const [list, [what, all]] of Object.entries(LISTS)) {
    count[all] = (backup.data[list] || []).length;
    const seen = [was, now].map(v => new Map(v[list].map(([id, , p]) => [id, p])));
    for (const { id, name } of backup.data[list] || []) {
      const [a, b] = [seen[0].get(id), seen[1].get(id)];
      if (!a || !b) differences.push(`${what} "${name}": ${a ? 'missing now' : b ? 'only there now' : 'in neither version'}`);
      else for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) differences.push(`${what} "${name}": ${k} was ${a[k]}, is ${b[k]}`);
    }
  }
  return { count, differences };
}
module.exports = { compare };

if (require.main === module) {
  const [file, other] = process.argv.slice(2);
  if (!file) { console.error('Usage: node tools/compare_backup.js <full backup .json> [<the other index.html>]'); process.exit(2); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-'));
  try {
    const old = other || path.join(dir, 'index.html');
    if (!other) fs.writeFileSync(old, execFileSync('git', ['show', 'origin/main:index.html'], { cwd: here, maxBuffer: 1e8 }));
    const { count, differences } = compare(old, path.join(here, 'index.html'), JSON.parse(fs.readFileSync(file, 'utf8')));
    console.log('Compared: ' + Object.entries(count).map(([all, n]) => `${all} ${n}`).join(', '));
    console.log(differences.length ? differences.join('\n') : 'All points are the same.');
    process.exitCode = differences.length ? 1 : 0;
  } finally { fs.rmSync(dir, { recursive: true }); }
}
