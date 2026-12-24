// Runs the real script from index.html in a vm with a minimal DOM that records
// every piece of HTML the app generates, for tests that need no browser.
// APP_HTML points it at another build.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(process.env.APP_HTML || path.join(__dirname, '..', 'index.html'), 'utf8');
const start = HTML.indexOf('\n<script>\n') + 10;
const SCRIPT = new vm.Script(HTML.slice(start, HTML.indexOf('\n</script>', start)));
const KEY = 'ls_army_builder', RESCUE = 'ls_army_builder_corrupt';

// store: shared between two boots to act as two tabs of one browser.
// disk.free: characters the browser will still store beyond what is there now.
function boot(store = {}, disk = { free: Infinity }) {
  const html = [], listeners = {}, byId = {};
  const el = (id = '') => {
    const classes = new Set(), props = {
      id, style: {}, dataset: {}, value: '', textContent: '', checked: false, options: [], children: [],
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
                   toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c)) },
      querySelector: () => el(), querySelectorAll: () => [], closest: () => null,
      insertAdjacentHTML: (_, h) => html.push(String(h)),
    };
    return new Proxy(props, {
      get: (t, k) => (k in t || typeof k === 'symbol' ? t[k] : /^(on|inner|text|parent|first|next|_)/.test(k) ? undefined : () => el()),
      set: (t, k, v) => { t[k] = v; if (k === 'innerHTML') html.push(String(v)); return true; },
    });
  };
  const body = el();
  const byIdGet = id => (byId[id] ??= el(id));
  const app = vm.createContext({
    console, URL, Blob, performance, navigator: {}, location: {}, innerWidth: 1200,
    setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame() {}, scrollTo() {},
    addEventListener: (type, fn) => { listeners[type] = fn; },
    open: () => ({ document: { write: h => html.push(String(h)), close() {}, open() {} }, focus() {}, print() {}, addEventListener() {} }),
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => {
        const growth = String(v).length - (k in store ? store[k].length : -k.length);
        if (growth > disk.free) throw new Error('QuotaExceededError');
        disk.free -= growth;
        store[k] = String(v);
      },
      removeItem: k => { if (k in store) disk.free += k.length + store[k].length; delete store[k]; },
    },
    document: { getElementById: byIdGet, querySelector: () => el(), querySelectorAll: () => [],
                addEventListener() {}, createElement: () => el(), body, activeElement: body, documentElement: el() },
  });
  app.window = app;
  SCRIPT.runInContext(app);
  const run = code => vm.runInContext(code, app);
  return {
    store, html, listeners, run, el: byIdGet,
    state: () => JSON.parse(run('JSON.stringify(state)')),
    disk: () => JSON.parse(store[KEY] ?? 'null'),
    // What a user does: paste into the page's import box, then press Import.
    paste(kind, data) {
      const [box, parse] = { army: ['import-army-text', '_parseImportArmyText'], taskforce: ['import-tf-text', '_parseImportTFText'],
        force: ['import-force-text', '_parseImportForceText'] }[kind] || ['import-text', '_parseImportDataText'];
      byIdGet(box).value = JSON.stringify({ app: 'laserstorm-army-builder', kind, version: 1, data });
      run(parse + '()');
    },
    importFile(kind, data) {
      this.paste(kind, data);
      run({ army: 'doImportArmy()', taskforce: 'doImportTF()', force: 'doImportForce()', full: 'doImport();doImport()' }[kind] || 'doImport()');
    },
    renderEverything() {
      run(`['builder','library','factions','taskforces','armies','forces','data'].forEach(showPage);
        exportSelectAll(); EXPORT_CATS.forEach(c=>{_exportOpenCats[c.key]=true}); renderExportPicker();
        state.customFactions.forEach(f=>showFactionDetail(f.id));
        state.taskForces.forEach(t=>{selectTF(t.id); printTF(t.id,'letter','color')});
        state.armies.forEach(a=>{selectArmy(a.id); printArmy(a.id,'letter','color')});
        state.expeditionaryForces.forEach(f=>{selectForce(f.id); printForce(f.id,'letter','color')});
        state.customUnits.forEach(u=>{editUnit(u.id); renderWeaponRows()});
        renderCustomTraitList(); renderFactionModalContent(); _renderCustomAssetList(); _renderCustomTFTypeList();
        openTFTemplatesModal();
        ['stand','weapon'].forEach(t=>{ builderWeapons=[{name:'W',mode:'ai',type:'p',range:0,shots:1,impact:0,traits:[]}]; openTraitPicker(t,0); });`);
    },
  };
}

// One of everything, wired together. Fresh copy per call.
const sample = () => ({
  customFactions: [{ id: 'fac_1', name: "Zog's <Own> & Co", icon: 'skull', color: '#aa0000', description: 'It\'s "fine" <ok>' }],
  customTraits: [{ id: 'tr1', name: "Zog's Luck", cost: 2, description: 'Re-roll "1"s & smile', faction: 'fac_1', type: 'both',
    reqs: [{ type: 'faction', vals: ['fac_1'] }, { type: 'class', vals: ['inf'] }], stackable: true, stackCap: 3, unitTrait: false }],
  customUnits: [
    { id: 'custom_1', name: "Boyz 'n' Co", class: 'inf', faction: 'fac_1', speed: 4, mobility: 'troop', aim: 5, assault: 1, saveNumber: 5, morale: 4,
      standTraits: [["Zog's Luck", 2, 'Re-roll "1"s & smile', 2]], allowedRoles: null,
      weapons: [{ name: 'Shoota "Big"', mode: 'ai', type: 'p', range: 2, shots: 2, impact: 1, traits: [['Frag', 0]] }] },
    { id: 'custom_2', name: 'Trukk', class: 'afv', faction: 'fac_1', speed: 12, mobility: 'track', aim: 5, assault: 0, saveNumber: 5, morale: 4,
      standTraits: [['Transport', 1.5, 'Carries', 2]], weapons: [] }],
  customTFTypes: [{ id: 'ctft_1', name: "Mob 'A'", slots: { inf: [1, 12], afv: [0, 4] } }],
  customTacticalAssets: [{ id: 'as1', name: "Zog's Eye", faction: 'fac_1', use: ['Activation'], fn: 'Look "hard" & <see>' }],
  taskForces: [{ id: 'tf_1', name: "Zog's Lads", tfType: 'ctft_1', commander: "O'Zog", faction: 'fac_1', notes: 'a & b', pointsLimit: 900, tacAsset: 'custom_as1',
    commanderRank: 'regular',
    units: [{ id: 'slot_1', unitId: 'custom_1', role: 'core', unitType: 'unit', quantity: 3, transport: 'custom_2' }] }],
  armies: [{ id: 'army_1', name: "Waagh & Co", faction: 'fac_1', bgCount: 3, pointsLimit: 2000, armyType: 'tf', bgIconMode: 'custom', symbol: 'skull', notes: "it's on",
    taskForceIds: ['tf_1'],
    battleGroups: [{ id: 'bg_1', name: "Zog's BG", symbol: 'skull', notes: '<3', entries: [{ id: 'e_1', tfId: 'tf_1', slotId: 'slot_1', qty: 2 }] }] },
  { id: 'army_2', name: 'Free', faction: null, bgCount: 3, pointsLimit: null, armyType: 'fp', taskForceIds: [],
    battleGroups: [{ id: 'bg_2', name: 'BG', symbol: 'flag', entries: [{ id: 'fpe_1', unitId: 'custom_1', unitType: 'unit', qty: 2, transport: 'custom_2' }] }] }],
  expeditionaryForces: [{ id: 'ef_1', name: 'Big "Push"', agCount: 3, pointsTarget: 5000, description: 'x & y', symbol: 'star',
    armyGroups: [{ id: 'ag_1', name: 'AG', symbol: 'star', description: '<go>', armyIds: ['army_1', 'army_2'] }] }],
  tfTemplates: [{ id: 'tft_1', name: "T'emplate", tfType: 'ctft_1', faction: 'fac_1', pointsLimit: 900,
    units: [{ unitId: 'custom_1', role: 'core', unitType: 'unit', quantity: 3 }] }],
});
const bundleFor = kind => {
  const d = sample();
  if (kind === 'taskforce') { d.taskForce = d.taskForces[0]; }
  if (kind === 'army') { d.army = d.armies[0]; }
  if (kind === 'force') { d.force = d.expeditionaryForces[0]; }
  return d;
};
const KINDS = ['full', 'selection', 'faction', 'taskforce', 'army', 'force'];
module.exports = { KEY, RESCUE, KINDS, boot, sample, bundleFor };
