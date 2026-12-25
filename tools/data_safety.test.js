// Data-safety tests: imports, saved data and recovery. No browser, no installs.
//
//   node --test tools/data_safety.test.js
//
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { KEY, RESCUE, KINDS, boot, sample, bundleFor } = require('./test_app.js');

// ---------------------------------------------------------------- injection
// One string that breaks out of HTML text, a quoted attribute and a JS string.
const POISON = `"<img src=x onerror=PWN()>');PWN();('`;
const decode = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function assertInert(html, where) {
  for (const h of html) {
    assert.ok(!h.includes('<img src=x'), `${where}: raw tag in ${h.slice(Math.max(0, h.indexOf('<img src=x') - 80), h.indexOf('<img src=x') + 40)}`);
    for (const [attr] of h.matchAll(/\son\w+="[^"]*"/g)) {
      // Inside a quoted JS string it is only text; anywhere else it is code.
      assert.ok(!decode(attr).replace(/'[^'\n]*'/g, "''").includes('PWN('), `${where}: handler ${attr}`);
    }
  }
}
function* leaves(o, trail = []) {
  for (const k of Object.keys(o)) {
    if (o[k] && typeof o[k] === 'object') yield* leaves(o[k], [...trail, k]);
    else yield [...trail, k];
  }
}
const setAt = (o, trail, v) => { trail.slice(0, -1).reduce((x, k) => x[k], o)[trail.at(-1)] = v; };

for (const kind of KINDS) {
  test(`no field of a shared ${kind} file can inject script`, () => {
    for (const trail of leaves(bundleFor(kind))) {
      const data = bundleFor(kind);
      setAt(data, trail, POISON);
      const app = boot();
      const where = `${kind} ${trail.join('.')}`;
      app.importFile(kind, data);
      try { app.renderEverything(); } catch (e) { assert.fail(`${where}: page crashed: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
      assertInert(app.html, where);
    }
  });
  test(`pasting a ${kind} file with fake list lengths is harmless`, () => {
    const app = boot();
    const data = Object.fromEntries(Object.keys(sample()).map(k => [k, { length: POISON }]));
    app.paste(kind, { ...data, army: { name: 'A' }, taskForce: { name: 'T' }, force: { name: 'F', agCount: POISON } });
    assertInert(app.html, kind);
  });
}

test('a save that is already poisoned is cleaned when the app opens', () => {
  const bad = sample();
  bad.customUnits[0].speed = POISON;
  bad.customUnits[1].id = POISON;
  const app = boot({ [KEY]: JSON.stringify({ schemaVersion: 1, ...bad }) });
  app.renderEverything();
  assertInert(app.html, 'load');
});

test('cleaning never alters ordinary data, including quotes and symbols in text', () => {
  const app = boot({ [KEY]: JSON.stringify({ schemaVersion: 1, ...sample() }) });
  assert.deepEqual(app.state(), { schemaVersion: 1, ...sample() });
});

// ------------------------------------------------------------------ merging
test('a full backup restores exactly', () => {
  const app = boot();
  app.importFile('full', sample());
  assert.deepEqual(app.disk(), { schemaVersion: 1, ...sample() });
});

// Everything an imported item points at must exist and be the right thing.
function assertWired(s) {
  const by = (list, id) => { const x = list.find(i => i.id === id); assert.ok(x, `dangling id ${id}`); return x; };
  const tf = s.taskForces.find(t => t.name === "Zog's Lads");
  if (tf) {
    assert.equal(by(s.customTFTypes, tf.tfType).name, "Mob 'A'");
    const asset = by(s.customTacticalAssets, tf.tacAsset.slice(7));
    assert.equal(by(s.customFactions, asset.faction).name, "Zog's <Own> & Co");
    assert.equal(by(s.customFactions, tf.faction).name, "Zog's <Own> & Co");
    assert.equal(by(s.customUnits, tf.units[0].unitId).name, "Boyz 'n' Co");
    assert.equal(by(s.customUnits, tf.units[0].transport).name, 'Trukk');
  }
  for (const a of s.armies) {
    a.taskForceIds.forEach(id => by(s.taskForces, id));
    a.battleGroups.flatMap(g => g.entries).forEach(e => (e.tfId ? by(by(s.taskForces, e.tfId).units, e.slotId) : by(s.customUnits, e.unitId)));
  }
  s.expeditionaryForces.forEach(f => f.armyGroups.forEach(g => g.armyIds.forEach(id => by(s.armies, id))));
  s.customUnits.forEach(u => by(s.customFactions, u.faction));
  s.customTraits.forEach(t => { by(s.customFactions, t.faction); by(s.customFactions, t.reqs[0].vals[0]); });
}
for (const kind of KINDS.slice(1)) {
  test(`importing a ${kind} keeps every link when ids clash with other local items`, () => {
    const app = boot();
    // Same ids as the file but different things, plus the very same faction under another id.
    app.importFile('full', { customFactions: [{ id: 'fac_1', name: 'Mine', color: '#111111', icon: 'flag' }, { ...sample().customFactions[0], id: 'fac_9', name: "ZOG'S <own> & co" }],
      customUnits: [{ id: 'custom_1', name: 'Mine', class: 'inf', faction: 'fac_1', standTraits: [], weapons: [] }],
      customTFTypes: [{ id: 'ctft_1', name: 'Mine', slots: { inf: [1, 2] } }],
      customTacticalAssets: [{ id: 'as1', name: 'Mine', faction: 'fac_1', use: [], fn: 'x' }] });
    app.importFile(kind, bundleFor(kind));
    const s = app.disk();
    const names = l => l.map(x => x.name);
    assert.deepEqual(names(s.customUnits), ['Mine', "Boyz 'n' Co", 'Trukk']);
    assert.equal(s.customFactions.length, 2);
    // compare faction names case-insensitively: the local spelling wins
    s.customFactions[1].name = "Zog's <Own> & Co";
    assertWired(s);
    assert.equal(s.customTraits.length, 1);
    const want = { faction: [0, 0, 0], selection: [1, 2, 1], taskforce: [1, 0, 0], army: [1, 1, 0], force: [1, 2, 1] }[kind];
    assert.deepEqual([s.taskForces.length, s.armies.length, s.expeditionaryForces.length], want);
  });
}

// ----------------------------------------------------------- failed imports
for (const kind of KINDS) {
  test(`a ${kind} import that fails half-way leaves the save, undo and backup reminder alone`, () => {
    const app = boot();
    app.importFile('full', { customUnits: [{ ...sample().customUnits[0], name: 'Mine' }] });
    app.run('saveState()');
    const before = { ...app.store }, steps = app.run('_undoStack.length'), state = app.state();
    // Fail after the data has been written, where the old rollback was blind.
    app.run(`{ const save = saveState; saveState = () => { save(); throw new Error('boom'); }; }`);
    app.importFile(kind, bundleFor(kind));
    assert.deepEqual(app.store, before);
    assert.deepEqual(app.state(), state);
    assert.equal(app.run('_undoStack.length'), steps);
  });
}

// ------------------------------------------------------------ corrupt saves
const CORRUPT = '{"customUnits":[{"na';
const banner = app => app.el('rescue-banner').style.display;

test('a corrupt save is set aside and the user is told', () => {
  const app = boot({ [KEY]: CORRUPT });
  assert.equal(app.store[RESCUE], CORRUPT);
  assert.equal(app.store[KEY], undefined);
  assert.equal(banner(app), 'block');
});

test('undo after a corrupt save never writes the corrupt data back', () => {
  const app = boot({ [KEY]: CORRUPT });
  app.importFile('full', sample());
  app.run('undoState()');
  assert.deepEqual(app.disk().customUnits, []);
  assert.deepEqual(app.state().customUnits, []);
});

test('undo ignores a history step it cannot read', () => {
  const app = boot({ [KEY]: JSON.stringify(sample()) });
  const before = app.store[KEY];
  app.run(`_undoStack.push('{"broken'); undoState();`);
  assert.equal(app.store[KEY], before);
});

test('a second corrupt save does not replace the first rescued copy', () => {
  const app = boot({ [KEY]: '{"second', [RESCUE]: CORRUPT });
  assert.ok(app.store[RESCUE].includes(CORRUPT) && app.store[RESCUE].includes('{"second'));
});

test('the rescue notice stays until the copy is discarded', () => {
  const app = boot({ [RESCUE]: CORRUPT });
  assert.equal(banner(app), 'block');
  app.run('discardRescue()');
  assert.equal(banner(app), 'none');
  assert.equal(app.store[RESCUE], undefined);
  assert.notEqual(banner(boot()), 'block');
});

test('undoing back to a poisoned save cleans it too', () => {
  const bad = sample();
  bad.customUnits[0].speed = POISON;
  const app = boot({ [KEY]: JSON.stringify({ schemaVersion: 1, ...bad }) });
  app.run('saveState(); undoState()');
  app.renderEverything();
  assertInert(app.html, 'undo');
});

// ---------------------------------------------------------------- two tabs
// The browser fires "storage" in every tab except the one that wrote.
function twoTabs() {
  const store = {}, a = boot(store), b = boot(store);
  const save = (from, to, name) => {
    from.run(`state.customFactions.push({id:'fac_'+uid(),name:'${name}',icon:'flag',color:'#111111'}); saveState();`);
    to.listeners.storage?.({ key: KEY, newValue: store[KEY] });
  };
  return { store, a, b, save, names: app => app.disk().customFactions.map(f => f.name) };
}
test('two tabs keep each other\'s work', () => {
  const { a, b, save, names } = twoTabs();
  save(a, b, 'from A'); save(b, a, 'from B'); save(a, b, 'from A again');
  assert.deepEqual(names(a), ['from A', 'from B', 'from A again']);
});
test('undo in one tab cannot erase what another tab saved since', () => {
  const { a, b, save, names } = twoTabs();
  save(b, a, 'mine'); save(a, b, 'theirs');
  b.run('undoState()');
  assert.deepEqual(names(b), ['mine', 'theirs']);
});
test('a tab reacting to another tab does not write, so they cannot ping-pong', () => {
  const { store, a, b, save } = twoTabs();
  save(a, b, 'x');
  const before = { ...store };
  b.listeners.storage?.({ key: KEY, newValue: store[KEY] });
  assert.deepEqual({ ...store }, before);
});
test('changes to unrelated keys, or a cleared save, leave the open tab alone', () => {
  const { a, b, save } = twoTabs();
  save(a, b, 'x');
  a.listeners.storage?.({ key: 'other', newValue: '1' });
  a.listeners.storage?.({ key: KEY, newValue: null });
  assert.equal(a.state().customFactions.length, 1);
  assert.ok(a.run('_undoStack.length') > 0);
});

// ------------------------------------------------------------ full storage
const unsaved = app => app.el('unsaved-banner').style.display === 'block';
const addFaction = (app, name) => app.run(`state.customFactions.push({id:'fac_'+uid(),name:'${name}',icon:'flag',color:'#111111'}); saveState();`);
const factions = data => data.customFactions.map(f => f.name);

test('when storage is full the user is told and the change stays open', () => {
  const disk = { free: Infinity }, app = boot({}, disk);
  addFaction(app, 'saved');
  assert.equal(unsaved(app), false);
  disk.free = 0;
  addFaction(app, 'too big');
  assert.equal(unsaved(app), true);
  assert.deepEqual(factions(app.state()), ['saved', 'too big']);
  assert.deepEqual(factions(app.disk()), ['saved']);
});
test('once there is room again the next save stores everything and clears the notice', () => {
  const disk = { free: 0 }, app = boot({}, disk);
  addFaction(app, 'a');
  disk.free = Infinity;
  addFaction(app, 'b');
  assert.equal(unsaved(app), false);
  assert.deepEqual(factions(app.disk()), ['a', 'b']);
});
test('undo steps back through unsaved changes one at a time', () => {
  const disk = { free: Infinity }, app = boot({}, disk);
  addFaction(app, 'saved');
  disk.free = 0;
  addFaction(app, 'one'); addFaction(app, 'two');
  app.run('undoState()');
  assert.deepEqual(factions(app.state()), ['saved', 'one']);
  assert.equal(unsaved(app), true);
  app.run('undoState()');
  assert.deepEqual(factions(app.state()), ['saved']);
  assert.equal(unsaved(app), false);
});
for (const kind of KINDS) {
  test(`a ${kind} import that does not fit changes nothing and says why`, () => {
    const disk = { free: Infinity }, app = boot({}, disk);
    addFaction(app, 'mine');
    const before = { ...app.store };
    disk.free = 0;
    app.importFile(kind, bundleFor(kind));
    assert.deepEqual(app.store, before);
    assert.deepEqual(factions(app.state()), ['mine']);
    assert.equal(unsaved(app), false);
    const box = { army: 'import-army-msg', taskforce: 'import-tf-msg', force: 'import-force-msg' }[kind] || 'data-import-msg';
    assert.match(app.el(box).innerHTML, /storage is full/);
  });
}
test('a healthy older save is not mistaken for a damaged one when storage is full', () => {
  const old = JSON.stringify(sample());   // no version stamp, so opening it writes a slightly longer one
  const app = boot({ [KEY]: old }, { free: 0 });
  assert.equal(app.store[KEY], old);
  assert.equal(app.store[RESCUE], undefined);
  assert.equal(app.state().customUnits.length, 2);
  assert.equal(unsaved(app), false);   // nothing the user did is at risk
});
test('unsaved work survives another tab saving, and does not overwrite that tab', () => {
  const store = {}, disk = { free: Infinity }, a = boot(store, disk), b = boot(store, disk);
  disk.free = 0;
  addFaction(a, 'unsaved in A');
  disk.free = Infinity;
  addFaction(b, 'saved in B');
  a.listeners.storage({ key: KEY, newValue: store[KEY] });
  assert.deepEqual(factions(a.state()), ['unsaved in A']);
  addFaction(a, 'more in A');
  assert.deepEqual(factions(b.disk()), ['saved in B']);
  assert.equal(unsaved(a), true);
});

// --------------------------------------------------------- backup reminder
const lastBackup = app => JSON.parse(app.store.ls_army_builder_backup ?? '{}').lastBackupAt;
function readyToBackUp() {
  const app = boot();
  addFaction(app, 'x');
  app.el('export-json-text').select = () => {};
  return app;
}
const settle = () => new Promise(r => setImmediate(r));

test('opening the backup window does not count as a backup', () => {
  const app = readyToBackUp();
  app.run('backupNudgeBackup()');
  assert.ok(!lastBackup(app));
});
test('downloading the full backup counts, downloading anything else does not', () => {
  const app = readyToBackUp();
  app.run('exportSelectAll(); doExportSelection(); downloadExportJSON()');
  assert.ok(!lastBackup(app));
  app.run('doExportFullBackup(); downloadExportJSON()');
  assert.ok(lastBackup(app));
});
test('copying counts only when the copy worked', async () => {
  const app = readyToBackUp();
  app.run('doExportFullBackup(); copyExportJSON()');   // no clipboard, as on plain http
  await settle();
  assert.ok(!lastBackup(app));
  app.run('navigator.clipboard = { writeText: () => Promise.reject(new Error("blocked")) }; copyExportJSON()');
  await settle();
  assert.ok(!lastBackup(app));
  app.run('navigator.clipboard = { writeText: () => Promise.resolve() }; copyExportJSON()');
  await settle();
  assert.ok(lastBackup(app));
});

// --------------------------------------------------- overwriting in the builder
const units = app => app.disk().customUnits.map(u => u.name);
function builderWith(first, next) {
  const app = boot();
  app.el('b-name').value = first; app.run('saveToLibrary()');
  app.el('b-name').value = next; app.run('saveToLibrary()');
  return app;
}
test('typing a new name over a saved unit does not replace it without asking', () => {
  assert.deepEqual(units(builderWith('Pact Rifles', 'Pact Tanks')), ['Pact Rifles']);
});
test('the question offers to keep both', () => {
  const app = builderWith('Pact Rifles', 'Pact Tanks');
  assert.match(app.el('b-edit-hint').innerHTML, /Pact Rifles.*Pact Tanks/s);
  app.run('saveAsNewUnit()');
  assert.deepEqual(units(app), ['Pact Rifles', 'Pact Tanks']);
});
test('or to rename it, after which plain updates save straight away', () => {
  const app = builderWith('Pact Rifles', 'Pact Tanks');
  app.run('saveToLibrary(true)');
  assert.deepEqual(units(app), ['Pact Tanks']);
  assert.match(app.el('b-edit-hint').innerHTML, /Editing <strong>Pact Tanks/);
  app.el('b-description').value = 'edited'; app.run('saveToLibrary()');
  assert.equal(app.disk().customUnits[0].description, 'edited');
});

// ------------------------------------------- malformed but harmless-looking files
function* everyPath(o, trail = []) {
  for (const k of Object.keys(o)) { yield [...trail, k]; if (o[k] && typeof o[k] === 'object') yield* everyPath(o[k], [...trail, k]); }
}
test('data with any field of the wrong type never breaks a page', () => {
  // Saves and imports share the same cleaning, so reloading one app covers both.
  const app = boot(), broken = [];
  for (const trail of everyPath(sample())) {
    for (const wrong of [null, {}, [], [[]], 7]) {
      const save = sample();
      setAt(save, trail, wrong);
      app.store[KEY] = JSON.stringify({ schemaVersion: 1, ...save });
      try { app.run('loadState()'); app.renderEverything(); } catch (e) { broken.push(`${trail.join('.')} = ${JSON.stringify(wrong)}: ${e.message}`); }
      app.html.length = 0;
    }
  }
  assert.deepEqual(broken.slice(0, 15), [], `${broken.length} cases`);
});

// ------------------------------------------------- when two versions exist
const notice = app => app.el('unsaved-text').textContent;
function diverged() {
  const store = {}, disk = { free: Infinity }, a = boot(store, disk);
  addFaction(a, 'base');
  const b = boot(store, disk);
  disk.free = 0; addFaction(a, 'A work'); disk.free = Infinity;
  addFaction(b, 'B work');
  a.listeners.storage({ key: KEY, newValue: store[KEY] });
  return { store, disk, a, b };
}
test('the notice says another tab saved, and a backup from here does not reset the reminder', () => {
  const { a } = diverged();
  assert.match(notice(a), /another tab/i);
  a.run('doExportFullBackup(); downloadExportJSON()');
  assert.ok(!lastBackup(a));
});
test('the user can choose this tab\'s version, and undo that choice', () => {
  const { a } = diverged();
  a.run('useThisVersion()');
  assert.deepEqual(factions(a.disk()), ['base', 'A work']);
  assert.equal(unsaved(a), false);
  a.run('undoState()');
  assert.deepEqual(factions(a.disk()), ['base', 'B work']);
});
test('importing while another tab is ahead gives that reason, not full storage', () => {
  const { a } = diverged();
  a.importFile('faction', bundleFor('faction'));
  assert.match(a.el('data-import-msg').innerHTML, /another tab/i);
  assert.deepEqual(factions(a.state()), ['base', 'A work']);
});
test('a tab that never heard about the other tab still does not overwrite it', () => {
  const store = {}, a = boot(store), b = boot(store);
  addFaction(b, 'from B');
  addFaction(a, 'from A');   // no storage event reached A
  assert.deepEqual(factions(b.disk()), ['from B']);
  assert.equal(unsaved(a), true);
});
test('undo after the stored save was cleared elsewhere takes back one step, not everything', () => {
  const app = boot();
  addFaction(app, 'one'); addFaction(app, 'two');
  delete app.store[KEY];
  addFaction(app, 'three');
  app.run('undoState()');
  assert.deepEqual(factions(app.disk()), ['one', 'two']);
});
test('undo brings back data in its current shape', () => {
  const old = { schemaVersion: 1, ...sample() };
  old.taskForces.push({ ...old.taskForces[0], id: 'tf_2', units: [{ ...old.taskForces[0].units[0] }] });   // same slot id twice
  const app = boot({ [KEY]: JSON.stringify(old) });
  addFaction(app, 'x'); app.run('undoState()');
  const [x, y] = app.state().taskForces;
  assert.notEqual(x.units[0].id, y.units[0].id);
});

// ------------------------------------------------ damaged save and full storage
test('a damaged save that cannot be copied is still offered, and never overwritten', () => {
  const app = boot({ [KEY]: CORRUPT }, { free: 0 });
  assert.equal(banner(app), 'block');
  app.run('_downloadText = t => { globalThis.got = t; }; downloadRescue()');
  assert.equal(app.run('got'), CORRUPT);
  addFaction(app, 'new');
  assert.equal(app.store[KEY], CORRUPT);
  assert.match(notice(app), /damaged/i);
});
test('discarding the damaged copy makes room and saves what was waiting', () => {
  for (const store of [{ [KEY]: CORRUPT.repeat(20) }, { [RESCUE]: CORRUPT.repeat(20) }]) {
    const app = boot(store, { free: 0 });
    addFaction(app, 'waiting');
    assert.equal(unsaved(app), true);
    app.importFile('faction', bundleFor('faction'));
    assert.match(app.el('data-import-msg').innerHTML, /damaged copy/);
    app.run('discardRescue()');
    assert.deepEqual(factions(app.disk()), ['waiting']);
    assert.equal(unsaved(app), false);
  }
});
test('discarding the damaged copy never deletes what another tab has saved since', () => {
  const store = { [KEY]: CORRUPT }, app = boot(store, { free: 0 });
  store[KEY] = JSON.stringify({ schemaVersion: 1, ...sample() });
  app.run('discardRescue()');
  assert.equal(app.disk().customUnits.length, 2);
});

// ---------------------------------------------------- honest messages and rollback
test('nothing claims to be saved while it is not', () => {
  const app = boot({}, { free: 0 });
  app.el('b-name').value = 'Late'; app.run('saveToLibrary()');
  assert.equal(app.el('b-save-btn').textContent, 'Not saved');
  app.run('resetAllData()');
  assert.doesNotMatch(app.el('data-import-msg').innerHTML, /has been reset/);
});
test('an empty army file says so even while something is unsaved', () => {
  const app = boot({}, { free: 0 });
  addFaction(app, 'x');
  app.importFile('army', {});
  assert.match(app.el('import-army-msg').innerHTML, /missing its army data/);
});
test('an import that fails keeps earlier unsaved work and its notice', () => {
  const app = boot({}, { free: 0 });
  addFaction(app, 'waiting');
  app.importFile('selection', bundleFor('selection'));
  assert.deepEqual(factions(app.state()), ['waiting']);
  assert.equal(unsaved(app), true);
});
test('leaving the page warns only while something is unsaved', () => {
  const disk = { free: Infinity }, app = boot({}, disk);
  const leave = () => { let warned = false; app.listeners.beforeunload({ preventDefault() { warned = true; } }); return warned; };
  addFaction(app, 'x'); assert.equal(leave(), false);
  disk.free = 0; addFaction(app, 'y'); assert.equal(leave(), true);
});

// ------------------------------------------------------- second review round
test('"Use this version" keeps the other version undoable even when it does not fit yet', () => {
  const { a, disk } = diverged();
  disk.free = 0;
  a.run("state.customFactions[0].description = 'x'.repeat(500); saveState(); useThisVersion()");
  assert.equal(unsaved(a), true);
  disk.free = Infinity;
  addFaction(a, 'later');
  const seen = [];
  while (a.run('_undoStack.length')) { a.run('undoState()'); seen.push(factions(a.state()).join()); }
  assert.ok(seen.includes('base,B work'), seen.join(' | '));
});
test('"Use this version" simply saves when the other version is gone', () => {
  const { a, store } = diverged();
  delete store[KEY];
  a.run('useThisVersion()');
  assert.deepEqual(factions(a.disk()), ['base', 'A work']);
});
test('importing exactly what is on screen is not called a success when it was not stored', () => {
  const { a } = diverged();
  const { schemaVersion, ...same } = a.state();
  a.importFile('full', same);
  assert.match(a.el('data-import-msg').innerHTML, /another tab/i);
  assert.ok(!lastBackup(a));
});
test('a successful import can be undone back to work that was never stored', () => {
  const disk = { free: Infinity }, app = boot({}, disk);
  addFaction(app, 'stored');
  disk.free = 0; addFaction(app, 'waiting'); disk.free = Infinity;
  app.importFile('selection', bundleFor('selection'));
  app.run('undoState()');
  assert.deepEqual(factions(app.state()), ['stored', 'waiting']);
});
test('a damaged save that stays put does not make two tabs reload each other forever', () => {
  const store = { [KEY]: CORRUPT }, disk = { free: 0 }, a = boot(store, disk), b = boot(store, disk);
  for (const tab of [a, b]) {
    tab.run('loads = 0; { const l = loadState; loadState = () => { loads++; l(); }; }');
    tab.listeners.storage({ key: KEY, newValue: CORRUPT });
    assert.equal(tab.run('loads'), 0);
  }
});
test('a late event about a save this tab already has does not clear its undo history', () => {
  const store = {}, app = boot(store);
  addFaction(app, 'mine');
  app.listeners.storage({ key: KEY, newValue: 'an older save' });
  assert.equal(app.run('_undoStack.length'), 1);
});
test('a backup window opened before another tab saved does not count as a backup', () => {
  const { a, b, save } = twoTabs();
  save(a, b, 'x');
  a.run('doExportFullBackup()');
  save(b, a, 'newer');
  a.run('downloadExportJSON()');
  assert.ok(!lastBackup(a));
});
test('once another tab has replaced the damaged save, the notice names the other tab', () => {
  const store = { [KEY]: CORRUPT }, app = boot(store, { free: 0 });
  addFaction(app, 'waiting');
  store[KEY] = JSON.stringify({ schemaVersion: 1, ...sample() });
  app.listeners.storage({ key: KEY, newValue: store[KEY] });
  assert.match(notice(app), /another tab/i);
});

// ------------------------------------------------------- ids that repeat in a file
// Nothing refers to an entry or a group, but the buttons find them by id: Remove took two.
const POINTS = `JSON.stringify([state.taskForces.map(tfPoints), state.armies.map(a=>[armyPoints(a),armyDeployedPoints(a)]), state.expeditionaryForces.map(forcePoolPoints)])`;
const LISTS = { customUnits: 'units', customFactions: 'factions', customTraits: 'traits', customTFTypes: 'task force types', customTacticalAssets: 'assets',
  taskForces: 'task forces', armies: 'armies', expeditionaryForces: 'forces', tfTemplates: 'templates' };
const mine = () => boot({ [KEY]: JSON.stringify({ ...sample(), armies: [{ ...sample().armies[1], name: 'Mine' }] }) });
const twinned = (list, change = {}) => { const d = sample(); d[list].push({ ...structuredClone(d[list][0]), name: 'Twin', ...change }); return d; };
function repeatedEntries() {
  const d = sample(), entry = d.armies[1].battleGroups[0].entries[0];
  d.armies[1].battleGroups[0].entries.push({ ...entry, unitId: 'custom_2', transport: null, qty: 1 }, { ...entry, id: undefined, qty: 1 }, { ...entry, id: undefined, qty: 3 });
  d.armies[1].battleGroups.push({ ...structuredClone(d.armies[1].battleGroups[0]), name: 'Same id' });
  d.expeditionaryForces[0].armyGroups.push({ ...d.expeditionaryForces[0].armyGroups[0], name: 'Same id', armyIds: [] });
  return d;
}
for (const [how, open] of [
  ['a restored backup', d => { const app = mine(); app.importFile('full', d); return app; }],
  ['a save', d => boot({ [KEY]: JSON.stringify({ schemaVersion: 1, ...d }) })],
]) {
  test(`entries and groups that share an id in ${how} are told apart, with the same points`, () => {
    const d = repeatedEntries(), app = open(d);
    const was = JSON.parse(boot({ [KEY]: JSON.stringify({ schemaVersion: 1, ...d }) }).run(POINTS));
    assert.deepEqual(JSON.parse(app.run(POINTS)), was);
    const { armies: [, army], expeditionaryForces: [force] } = app.state();
    const entries = army.battleGroups.flatMap(g => g.entries);
    const strip = l => l.map(({ id, ...e }) => JSON.parse(JSON.stringify(e)));
    assert.deepEqual(strip(entries), strip(d.armies[1].battleGroups.flatMap(g => g.entries)));   // nothing lost or reordered
    for (const list of [entries, army.battleGroups, force.armyGroups]) {
      assert.ok(list.every(x => typeof x.id === 'string' && x.id));
      assert.equal(new Set(list.map(x => x.id)).size, list.length);
    }
    assert.equal(entries[0].id, d.armies[1].battleGroups[0].entries[0].id);   // the first keeps its own
    app.run(`removeFPEntry('army_2', state.armies[1].battleGroups[0].id, state.armies[1].battleGroups[0].entries[0].id)`);
    assert.equal(app.state().armies[1].battleGroups.flatMap(g => g.entries).length, entries.length - 1);
  });
}
for (const [list, what] of Object.entries(LISTS)) {
  test(`a shared file with two ${what} of one id is refused before anything changes`, () => {
    const app = mine(), before = [JSON.stringify(app.state()), app.store[KEY], app.run('_undoStack.length')];
    app.importFile('selection', twinned(list));
    assert.deepEqual([JSON.stringify(app.state()), app.store[KEY], app.run('_undoStack.length')], before);
    assert.match(app.html.join('\n'), new RegExp(`two ${what} with the same id.*Twin.*Nothing was imported`, 's'));
  });
  test(`a backup with two ${what} of one id keeps both, and the one its lists use`, () => {
    const d = twinned(list), app = mine();
    // what the published version shows for the same data
    const was = JSON.parse(boot({ [KEY]: JSON.stringify({ schemaVersion: 1, ...sample() }) }).run(POINTS));
    app.paste('full', d);
    assert.match(app.html.join('\n'), new RegExp(`two ${what} with the same id.*Twin`, 's'));
    app.run('doImport();doImport()');
    const now = app.state()[list];
    assert.equal(now.length, d[list].length);
    assert.equal(new Set(now.map(x => x.id)).size, now.length);
    const points = JSON.parse(app.run(POINTS));
    if (list === 'taskForces') points[0].pop();
    if (list === 'armies') points[1].pop();
    if (list === 'expeditionaryForces') points[2].pop();
    assert.deepEqual(points, was);
  });
}
test('of two units with one id, lists keep the one that gave them their points', () => {
  const d = twinned('customUnits', { speed: 12 }), app = mine();
  app.importFile('full', d);
  const { customUnits, taskForces } = app.state();
  assert.equal(customUnits.find(u => u.id === taskForces[0].units[0].unitId).name, 'Twin');   // the last one, as in the published version
  assert.ok(customUnits.some(u => u.name === "Boyz 'n' Co" && u.id !== 'custom_1'));
});
for (const kind of ['army', 'taskforce', 'force', 'faction']) {
  test(`a shared ${kind} file with two units of one id is refused too`, () => {
    const app = mine(), before = JSON.stringify(app.state()), d = bundleFor(kind);
    d.customUnits.push({ ...d.customUnits[0], name: 'Twin', speed: 12 });
    app.importFile(kind, d);
    assert.equal(JSON.stringify(app.state()), before);
    assert.match(app.html.join('\n'), /two units with the same id/);
  });
}

// ------------------------------------------- tools/compare_backup.js, as it is run
const NOW = process.env.APP_HTML || path.join(__dirname, '..', 'index.html');
// change: [text in the app, replacement] for the "published" version. backup: an object, or the file's raw text.
function compareRun(backup, change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-test-'));
  try {
    const html = fs.readFileSync(NOW, 'utf8'), other = path.join(dir, 'other.html'), file = path.join(dir, 'b.json');
    if (change) assert.ok(html.includes(change[0]), change[0]);
    fs.writeFileSync(other, change ? html.replace(...change) : html);
    fs.writeFileSync(file, typeof backup === 'string' ? backup : JSON.stringify(backup));
    const r = spawnSync(process.execPath, [path.join(__dirname, 'compare_backup.js'), file, other], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout.trim().split('\n'), err: r.stderr.trim() };
  } finally { fs.rmSync(dir, { recursive: true }); }
}
const backupOf = data => ({ app: 'laserstorm-army-builder', kind: 'full', version: 1, data });

test('comparing equal lists says so, with what was compared', () => {
  assert.deepEqual(compareRun(backupOf(sample())), { code: 0, out: ['Compared: units 2, task forces 1, armies 2, forces 1', 'All points are the same.'], err: '' });
});
for (const [what, change, expected] of [
  ['unit', ['const ptsSave = ci.baseSave - saveNumber;', 'const ptsSave = ci.baseSave - saveNumber + (unit.class==="afv" ? 5 : 0);'], /^unit "Trukk": unitPts was \d+, is \d+$/],
  ['task force', ['function tfPoints(tf) {', 'function tfPoints(tf) { return 7;'], /^task force "Zog's Lads": points was 7, is \d+$/],
  ['army', ['function armyDeployedPoints(a) {', 'function armyDeployedPoints(a) { return 7;'], /^army "Free": deployed was 7, is \d+$/],
  ['force', ['function forcePoolPoints(force) {', 'function forcePoolPoints(force) { return 7;'], /^force "Big \\"Push\\"": points was 7, is \d+$/],
]) {
  test(`comparing names a ${what} whose points differ, old value first`, () => {
    const { code, out } = compareRun(backupOf(sample()), change);
    assert.equal(code, 1);
    assert.ok(out.some(l => expected.test(l)), out.join('\n'));
    assert.ok(!out.includes('All points are the same.'));
    if (what === 'unit') assert.ok(!out.some(l => l.startsWith('unit "Boyz')), out.join('\n'));
  });
}
test('comparing names a record that only one version keeps', () => {
  const { code, out } = compareRun(backupOf(sample()), ['function loadState() {', 'function loadState() { _load(); state.armies.pop(); }\nfunction _load() {']);
  assert.equal(code, 1);
  assert.ok(out.includes('army "Free": only there now'), out.join('\n'));
});
for (const list of ['customUnits', 'taskForces', 'armies', 'expeditionaryForces']) {
  test(`comparing never calls two ${list} with one id the same`, () => {
    const data = sample();
    data[list].push({ ...data[list][0], name: 'Twin' });
    const { code, out } = compareRun(backupOf(data));
    assert.equal(code, 1);
    assert.match(out.join('\n'), /"Twin": has the same id as another one, so neither can be compared/);
    assert.ok(!out.includes('All points are the same.'));
  });
}
// The app makes only text ids. Others it rewrites as it loads them: 7 becomes "7", and a quote "_".
const renamed = pairs => JSON.parse(pairs.reduce((s, [from, to]) => s.replaceAll(JSON.stringify(from), JSON.stringify(to)), JSON.stringify(sample())));
for (const [what, data] of [
  ['a number as a unit id', renamed([['custom_1', 7]])],
  ['ids with quotes and signs', renamed([['custom_1', 'c&1'], ['tf_1', "t'f"], ['army_1', 'a<1'], ['ef_1', 'e"f']])],
]) {
  test(`comparing ${what} is not a false alarm`, () => {
    const { code, out } = compareRun(backupOf(data));
    assert.deepEqual([code, out.slice(1)], [0, ['All points are the same.']]);
  });
}
test('comparing with a version that keeps numbers as ids is not a false alarm', () => {
  const rule = 'if(_WORDS.has(key) && v!=null) v =';
  const { code, out } = compareRun(backupOf(renamed([['custom_1', 7]])), [rule, 'if(_WORDS.has(key) && v!=null && typeof v!=="number") v =']);
  assert.deepEqual([code, out.slice(1)], [0, ['All points are the same.']]);
});
for (const [a, b] of [[7, '7'], ['a<', 'a>']]) {
  test(`comparing sees that ids ${JSON.stringify(a)} and ${JSON.stringify(b)} become one`, () => {
    const data = sample();
    data.customUnits[0].id = a; data.customUnits[1].id = b;
    const { code, out } = compareRun(backupOf(data));
    assert.equal(code, 1);
    assert.equal(out.filter(l => /^unit .* has the same id as another one/.test(l)).length, 2, out.join('\n'));
  });
}
test('comparing still reports links that numbers as ids lose', () => {
  // the published version, which keeps numbers, stood in for by one that keeps these links
  const { code, out } = compareRun(backupOf(renamed([['tf_1', 7]])), ['a.taskForceIds = strings(a.taskForceIds)', 'a.taskForceIds = a.taskForceIds.map(String)']);
  assert.equal(code, 1);
  assert.ok(out.some(l => /^army "Waagh & Co": points was [1-9]\d*, is 0$/.test(l)), out.join('\n'));
  assert.ok(!out.some(l => l.includes('missing')), out.join('\n'));
});
for (const [what, backup, message] of [
  ['no data', { app: 'laserstorm-army-builder', kind: 'full' }, /holds no lists/],
  ['data that is a list', backupOf([]), /holds no lists/],
  ['data that is text', backupOf('abc'), /holds no lists/],
  ['empty data', backupOf({}), /Nothing to compare/],
  ['only empty lists', backupOf({ customUnits: [], armies: [] }), /Nothing to compare/],
  ['a list that is not one', backupOf({ ...sample(), customUnits: {} }), /damaged: "customUnits"/],
  ['an empty record', backupOf({ ...sample(), armies: [null] }), /damaged: "armies"/],
  ['a record without an id', backupOf({ ...sample(), armies: [{ name: 'x' }] }), /damaged: "armies"/],
  ['another kind of file', { ...backupOf(sample()), kind: 'army' }, /not a full backup/],
  ['cut off text', JSON.stringify(backupOf(sample())).slice(0, 500), /JSON/],
  ['an empty file', '', /JSON/],
]) {
  test(`comparing ${what} is an error, not a result`, () => {
    const { code, out, err } = compareRun(backup);
    assert.equal(code, 2);
    assert.deepEqual(out, ['']);
    assert.match(err, message);
    assert.equal(err.split('\n').length, 1, err);
  });
}
test('comparing with a file that is not the app is an error', () => {
  const { code, err } = compareRun(backupOf(sample()), [fs.readFileSync(NOW, 'utf8'), () => '<p>hello</p>']);
  assert.equal(code, 2);
  assert.match(err, /could not open the lists/i);
});
test('a name cannot fake a line of the comparison', () => {
  const data = sample();
  data.armies[1].name = 'x\nAll points are the same.';
  const { code, out } = compareRun(backupOf(data), ['function armyDeployedPoints(a) {', 'function armyDeployedPoints(a) { return 7;']);
  assert.equal(code, 1);
  assert.ok(!out.includes('All points are the same.') && !out.some(l => l.startsWith('All points')), out.join('\n'));
});
