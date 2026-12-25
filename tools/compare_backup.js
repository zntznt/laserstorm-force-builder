// Compares the points of your own lists between the published version and this one.
//
//   node tools/compare_backup.js <full backup .json> [<the other index.html>]
//
// Without the second file it uses origin/main, as last fetched. Needs no browser.
// Reads the backup only: nothing is sent, saved or changed. Exit code 1: something
// differs, or can't be told apart. 2: nothing was compared.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const here = path.join(__dirname, '..');

const LISTS = { customUnits: ['unit', 'units'], taskForces: ['task force', 'task forces'], armies: ['army', 'armies'], expeditionaryForces: ['force', 'forces'] };
// An id as the app loads it, see _cleanValue: always text, without characters that could break the page.
const key = id => String(id).replace(/[<>"'`&\\\x00-\x1f]/g, '_');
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
  const { data } = backup;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('That backup holds no lists.');
  for (const list of Object.keys(LISTS))
    if (data[list] !== undefined && !(Array.isArray(data[list]) && data[list].every(r => r?.id))) throw new Error(`That backup is damaged: "${list}" is not a list of records with ids.`);
  if (!Object.keys(LISTS).some(list => data[list]?.length)) throw new Error('Nothing to compare: that backup has no units, task forces, armies or forces.');
  const [was, now] = [oldHtml, newHtml].map(html => {
    try { return points(html, data); } catch (e) { throw new Error(`Could not open the lists with ${html}: ${e.message}`); }
  });
  const count = {}, differences = [];
  for (const [list, [what, all]] of Object.entries(LISTS)) {
    const records = data[list] || [], ids = records.map(r => key(r.id));
    count[all] = records.length;
    const seen = [was, now].map(v => new Map(v[list].map(([id, , p]) => [key(id), p])));
    for (const [i, { name }] of records.entries()) {
      const id = ids[i];
      const say = text => differences.push(`${what} ${JSON.stringify(name)}: ${text}`);   // quoted, so a name can't add a line
      const [a, b] = [seen[0].get(id), seen[1].get(id)];
      if (ids.indexOf(id) !== ids.lastIndexOf(id)) say('has the same id as another one, so neither can be compared');
      else if (!a || !b) say(a ? 'missing now' : b ? 'only there now' : 'in neither version');
      else for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) say(`${k} was ${a[k]}, is ${b[k]}`);
    }
  }
  return { count, differences };
}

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
} catch (e) {
  console.error('Not compared. ' + e.message.replace(/\s+/g, ' '));
  process.exitCode = 2;
} finally { fs.rmSync(dir, { recursive: true }); }
