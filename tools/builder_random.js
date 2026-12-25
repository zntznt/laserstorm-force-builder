// Random work in the unit builder, checked after every step. Hand-written tests
// kept missing orders of events in which undo left something stale behind.
//
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to browser> node tools/builder_random.js [first seed] [runs] [steps]
//
// Run by hand after changing undo, _syncBuilder, saveCustomTrait or anything that
// sets units aside. A failure prints its seed and last steps; the same seed repeats it.
// ENGINE=firefox uses Firefox. APP_HTML points it at another build.
const path = require('node:path');
const APP = 'file://' + (process.env.APP_HTML || path.join(__dirname, '..', 'index.html'));
const [first = 1, runs = 60, steps = 150] = process.argv.slice(2).map(Number);

function play([seed, steps]) {
  let x = seed * 7919 + 1;
  const R = n => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor(x / 65536) % n; };
  const any = l => l[R(l.length || 1)];
  const $ = id => document.getElementById(id), fire = (e, type) => e.dispatchEvent(new Event(type, { bubbles: true }));
  const trait = (id, name, o) => ({ id, name, cost: 1, description: 'd', faction: '', type: 'both', reqs: [], stackable: false, stackCap: null, unitTrait: false, ...o });
  const weapon = (name, traits) => ({ name, mode: 'gp', type: 'p', range: 10, shots: 2, impact: 1, traits });
  const unit = (id, name, o) => ({ id, name, description: '', class: 'inf', faction: '', customSize: 6, standTraits: [['Aa', 3, 'own'], ['Bb', 1, 'd']],
    weapons: [weapon('w1', [['Aa', 4, 'd']]), weapon('w2', [['Aa', 1, 'd'], ['Bb', 7, 'd']])], speed: 4, mobility: 'troop', aim: 5, assault: 0, saveNumber: 5, morale: 4, allowedRoles: null, ...o });
  state.customFactions = [{ id: 'f1', name: 'Fac', icon: 'flag', color: '#aa5500', description: '' }];
  state.customTraits = [trait('a', 'Aa'), trait('b', 'Bb'), trait('c', 'Cc', { stackable: true, stackCap: 5 })];
  state.customUnits = [unit('u1', 'One'), unit('u2', 'Two', { faction: 'f1', standTraits: [['Cc', 2, 'd', 3]] }), unit('u3', 'Three')];
  saveState();
  _undoStack.length = 0;
  editUnit('u1');

  const past = [], log = [], unsaved = new Set();
  let texts = 0, names = 0, touched = false, touches = 0, backup = JSON.stringify(state);
  const library = () => JSON.stringify([state.customUnits, state.customTraits, state.customFactions, state.armies]);
  const traits = u => JSON.stringify([u.standTraits || [], ...(u.weapons || []).map(w => w.traits || [])]);
  const form = () => traits(gatherBuilderUnit());
  const touch = () => { touched = true; touches++; };
  const change = (what, f) => {
    const step = { library: library(), form: form(), id: _formId, touches }, top = _undoStack.at(-1);
    f(); log.push(what);
    if (_undoStack.at(-1) !== top) { past.push(step); if (past.length > _UNDO_LIMIT) past.shift(); }
  };
  const save = (what, f) => {
    if (!$('b-name').value || what !== 'save') $('b-name').value = 'N' + ++names;
    const text = $('b-description').value, settled = _keptUnits.filter(k => k.formId === _formId).map(k => k.unit.description);
    change(what, f);
    if (state.customUnits.some(u => u.id === editingUnitId && u.description === text)) { [text, ...settled].forEach(t => unsaved.delete(t)); touched = false; }
  };
  const OPS = {
    trait() {
      const t = any(state.customTraits); if (!t) return;
      const cost = any([0, 1, 2, 3, 4, 7, -1]), name = R(4) ? t.name : t.name[0] + t.id + R(4);
      if (state.customTraits.some(o => o !== t && o.name === name)) return;
      change(`trait ${t.name}: ${name} ${cost}`, () => { openCustomTraitModal(); editCustomTrait(t.id); $('ct-name').value = name; $('ct-cost').value = cost; saveCustomTrait(); closeModal('modal-custom-trait'); });
    },
    undo() {
      const step = past.pop(); if (!step) return;
      undoState(); log.push('undo');
      if (library() !== step.library) return 'undo did not bring the library back';
      if (step.id === _formId && step.touches === touches && form() !== step.form) return `undo left other traits in the form: ${form()} instead of ${step.form}`;
    },
    type() { unsaved.delete($('b-description').value); const t = 'text' + ++texts; $('b-description').value = t; unsaved.add(t); log.push(t); },
    open() { const u = any(state.customUnits); if (u) { editUnit(u.id); log.push('open ' + u.name); } },
    save() { save('save', () => saveToLibrary(true)); },
    saveNew() { if (editingUnitId) save('save as new', () => saveAsNewUnit()); },
    pick() {
      if (R(2) || !builderWeapons.length) openTraitPicker('stand'); else openTraitPicker('weapon', 0);
      const boxes = () => [...document.querySelectorAll('#trait-modal-list .trait-row:not([aria-disabled]) input[type=checkbox]')].filter(b => b.value.startsWith('custom_'));
      const box = any(boxes()), before = form(), flip = b => { b.checked = !b.checked; fire(b, 'change'); };
      if (box) { flip(box); if (R(2)) flip(boxes().find(b => b.value === box.value)); log.push('pick ' + box.value); }
      if (form() !== before) touch(); else touches++;   // off and on again: chosen anew
      closeTraitModal();
    },
    weapon() { if (R(2) && builderWeapons.length > 1) removeWeapon(R(builderWeapons.length)); else addWeaponRow(); touched = touched || 'weapons'; touches++; log.push('weapon'); },
    cut() {   // an undo in between leaves only the library to tell what each weapon paid; too rare by chance
      OPS.copy(); const e = OPS.undo(); if (e || !state.customUnits.length) return e;
      OPS.open(); touched = false; OPS.weapon();
    },
    bringBack() { if (_keptUnits.length) { bringBackUnit(); touch(); log.push('bring back'); } },
    class() { $('b-class').value = any(['inf', 'afv', 'fg']); fire($('b-class'), 'change'); touch(); log.push('class ' + $('b-class').value); },
    reset() { resetBuilder(); log.push('reset'); },
    copy() { const u = any(state.customUnits); if (u) change('clone ' + u.name, () => cloneUnit(u.id)); },
    remove() { const u = any(state.customUnits); if (u) change('delete ' + u.name, () => deleteCustomUnit(u.id)); },
    otherTab() {
      const s = JSON.parse(localStorage.getItem('ls_army_builder')), u = s.customUnits[0], what = any(['speed', 'trait', 'army', 'own cost']);
      if (what === 'speed' && u) u.speed = 3 + R(6);
      if (what === 'trait' && s.customTraits[0]) s.customTraits[0].cost = R(9);
      if (what === 'army') s.armies.push({ id: 'x' + ++names, name: 'x', bgCount: 1, armyType: 'tf', taskForceIds: [], battleGroups: [] });
      if (what === 'own cost' && u?.standTraits[0]) u.standTraits[0][1] = R(9);
      localStorage.setItem('ls_army_builder', JSON.stringify(s));
      window.dispatchEvent(new StorageEvent('storage', { key: 'ls_army_builder', newValue: 'x' }));
      past.length = 0; touches++; log.push('other tab: ' + what);
    },
    conflict() {   // both tabs changed something, and this one's version is kept
      const s = JSON.parse(localStorage.getItem('ls_army_builder')), t = any(s.customTraits); if (!t) return;
      t.cost = any([1, 3, 4, 7].filter(c => c !== t.cost));   // often what a unit pays on its own
      localStorage.setItem('ls_army_builder', JSON.stringify(s));
      change('conflict', () => { state.armies.push({ id: 'x' + ++names, name: 'x', bgCount: 1, armyType: 'tf', taskForceIds: [], battleGroups: [] }); saveState(); });
      const edits = R(3); for (let i = 0; i < edits; i++) OPS.trait();
      useThisVersion();
      past.push({ library: JSON.stringify([s.customUnits, s.customTraits, s.customFactions, s.armies]) });
      if (R(2)) for (let i = 0; i < edits + 2; i++) { const e = OPS.undo(); if (e) return e; }   // through the other version and back
    },
    restore() {
      if (R(2)) { backup = JSON.stringify(state); log.push('backup'); return; }
      change('restore', () => { _pendingImport = { kind: 'full', data: _cleanBundle(JSON.parse(backup)) }; _fullImportArmed = true; doImport(); });
    },
  };
  const often = ['trait', 'trait', 'trait', 'trait', 'undo', 'undo', 'undo', 'undo', 'type', 'open', 'open', 'save', 'saveNew', 'saveNew', 'pick', 'pick', 'bringBack', 'reset', 'copy', 'remove', 'weapon', 'cut', 'cut', 'class', 'conflict'];
  const wrong = () => {
    const u = editingUnitId && state.customUnits.find(u => u.id === editingUnitId), f = gatherBuilderUnit();
    if (editingUnitId && !u) return 'the form edits a unit that is gone';
    if (u && !_builderDirty()) {
      const k = ['name', 'description', 'class', 'speed', 'mobility', 'aim', 'morale'].find(k => String(f[k]) !== String(u[k] ?? ''));
      if (k) return `the form counts as saved, but its ${k} is ${f[k]} and the library has ${u[k]}`;
      if (state.customFactions.some(x => x.id === u.faction) && f.faction !== u.faction) return 'the form counts as saved, but has another faction';
    }
    if (u && (!_builderDirty() || !touched) && traits(f) !== traits(u)) return `traits nobody touched: ${traits(f)} in the form, ${traits(u)} in the library`;
    if (u && touched === 'weapons') {   // the ones that are left, by name: new ones have none
      const own = v => JSON.stringify([v.standTraits, ...f.weapons.filter(w => w.name).map(w => v.weapons.find(o => o.name === w.name)?.traits)]);
      if (own(f) !== own(u)) return `after a weapon was added or removed: ${own(f)} in the form, ${own(u)} in the library`;
    }
    for (const t of unsaved) if (f.description !== t && !_keptUnits.some(k => k.unit.description === t) && !state.customUnits.some(u => u.description === t)) return `unsaved work is gone: ${t}`;
  };
  for (let i = 0; i < steps; i++) {
    const id = _formId, op = R(12) ? any(often) : any(['otherTab', 'restore']);
    const e = OPS[op]() || (_formId !== id && !['bringBack', 'cut'].includes(op) && (touched = false), wrong());
    if (e) return `step ${i}: ${e}\n  after: ${log.slice(-15).join(', ')}`;
  }
}

(async () => {
  const engine = require(process.env.PLAYWRIGHT || 'playwright')[process.env.ENGINE || 'chromium'];
  const browser = await engine.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  let failed = 0;
  for (let seed = first; seed < first + runs; seed++) {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(APP);
    const e = await page.evaluate(play, [seed, steps]).catch(e => e.message) || errors[0];
    if (e) { failed++; console.log(`seed ${seed}, ${e}`); }
    await page.close();
  }
  await browser.close();
  console.log(`${runs} runs of ${steps} steps, ${failed} wrong`);
  process.exitCode = failed ? 1 : 0;
})();
