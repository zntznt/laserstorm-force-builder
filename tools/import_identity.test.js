// Two different things that share a name must stay two things, with every
// reference intact, through import, save, export and reload.
//
//   node --test tools/import_identity.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { KEY, KINDS, boot, sample, bundleFor } = require('./test_app.js');
const MERGING = KINDS.filter(k => k !== 'full');

const names = list => list.map(x => x.name);
const notes = app => app.el('import-notes-list').innerHTML;
const notesShown = app => app.run("_dialogs.some(d => d.id === 'modal-import-notes')");
const find = (list, id) => { const x = list.find(i => i.id === id); assert.ok(x, `nothing has id ${id}`); return x; };
const reload = app => boot({ ...app.store });
const exported = (app, code) => { app.run(code); return JSON.parse(app.el('export-json-text').value); };
const tfPoints = (app, name) => app.run(`tfPoints(state.taskForces.find(t => t.name === ${JSON.stringify(name)}))`);

// What the sender has: the shared sample, plus a trait on a weapon.
function sender() {
  const s = sample();
  s.customUnits[0].weapons[0].traits.push(["Zog's Luck", 2, 'Re-roll "1"s & smile', 1]);
  return s;
}
// What the receiver has: other people's work under exactly the same names.
function rival() {
  return {
    customFactions: [{ id: 'fac_mine', name: "Zog's <Own> & Co", icon: 'flag', color: '#00aa00', description: 'mine' }],
    customTraits: [{ id: 'tr_mine', name: "Zog's Luck", cost: 9, description: 'something else', type: 'both', reqs: [], stackable: true, stackCap: 3 }],
    customUnits: [{ ...sample().customUnits[0], id: 'custom_mine', faction: 'fac_mine', speed: 9, standTraits: [], weapons: [] }],
    customTFTypes: [{ id: 'ctft_mine', name: "Mob 'A'", slots: { inf: [1, 2] } }],
    customTacticalAssets: [{ id: 'as_mine', name: "Zog's Eye", faction: null, use: ['Deployment'], fn: 'mine' }],
  };
}
const withData = d => boot({ [KEY]: JSON.stringify({ schemaVersion: 1, customUnits: [], customFactions: [], customTraits: [], customTFTypes: [], customTacticalAssets: [], taskForces: [], armies: [], expeditionaryForces: [], tfTemplates: [], ...d }) });
const file = (kind, from = sender()) => {
  const d = structuredClone(from);
  if (kind === 'taskforce') d.taskForce = d.taskForces[0];
  if (kind === 'army') d.army = d.armies[0];
  if (kind === 'force') d.force = d.expeditionaryForces[0];
  return d;
};

// Follows every reference from the imported task force and checks what it finds
// against the sender's data, so a swap shows up wherever it happens.
function assertSendersTaskForce(s) {
  const src = sender(), tf = s.taskForces.find(t => t.name === "Zog's Lads");
  const unit = find(s.customUnits, tf.units[0].unitId);
  assert.equal(unit.speed, src.customUnits[0].speed);
  assert.equal(unit.weapons.length, 1);
  const trait = s.customTraits.find(t => t.name === unit.standTraits[0][0]);
  assert.equal(trait.description, src.customTraits[0].description);
  assert.equal(unit.weapons[0].traits[1][0], trait.name);
  assert.deepEqual(find(s.customTFTypes, tf.tfType).slots, src.customTFTypes[0].slots);
  const asset = find(s.customTacticalAssets, tf.tacAsset.slice(7));
  assert.equal(asset.fn, src.customTacticalAssets[0].fn);
  for (const id of [unit.faction, tf.faction, asset.faction, trait.faction, trait.reqs[0].vals[0]]) assert.equal(find(s.customFactions, id).color, '#aa0000');
  assert.equal(find(s.customUnits, tf.units[0].transport).name, 'Trukk');
}

test('reproduction: a shared army keeps its own unit and its points', () => {
  const from = withData(sender()), to = withData(rival());
  to.importFile('army', exported(from, "exportArmy('army_1')").data);
  assertSendersTaskForce(to.disk());
  assert.equal(tfPoints(to, "Zog's Lads"), tfPoints(from, "Zog's Lads"));
});

for (const kind of ['selection', 'taskforce', 'army', 'force']) {
  test(`${kind}: every clash is kept apart through import, save, reload, export and import again`, () => {
    const to = withData(rival());
    to.importFile(kind, file(kind));
    assertSendersTaskForce(to.state());
    assertSendersTaskForce(to.disk());
    const again = reload(to);
    assertSendersTaskForce(again.state());
    const id = again.state().taskForces[0].id;
    const onward = withData(rival());
    onward.importFile('taskforce', exported(again, `exportTF('${id}')`).data);
    assertSendersTaskForce(onward.disk());
  });
}
for (const kind of MERGING) {
  test(`${kind}: nothing the receiver already had is changed`, () => {
    const to = withData(rival());
    to.importFile(kind, file(kind));
    const s = to.disk();
    for (const [key, items] of Object.entries(rival())) for (const item of items) assert.deepEqual(find(s[key], item.id), item);
  });
  test(`${kind}: importing the same file twice adds no second copy of anything in the library`, () => {
    const to = withData(rival());
    to.importFile(kind, file(kind));
    const count = s => ['customFactions', 'customTraits', 'customUnits', 'customTFTypes', 'customTacticalAssets'].map(k => s[k].length);
    const once = count(to.disk());
    to.importFile(kind, file(kind));
    assert.deepEqual(count(to.disk()), once);
  });
  test(`${kind}: the user is told what was kept apart, and undo removes the import`, () => {
    const to = withData(rival()), before = to.disk();
    to.importFile(kind, file(kind));
    assert.ok(notesShown(to));
    assert.match(notes(to), /Zog&#39;s &lt;Own&gt; &amp; Co.*\(imported\)/s);
    assert.match(notes(to), /Zog&#39;s Luck.*\(imported\)/s);
    to.run("closeModal('modal-import-notes'); undoState()");
    assert.deepEqual(to.disk(), before);
  });
  test(`${kind}: with nothing in the way there is nothing to report, and names are untouched`, () => {
    const to = boot();
    to.importFile(kind, file(kind));
    assert.ok(!notesShown(to));
    assert.deepEqual(names(to.disk().customUnits), names(sender().customUnits));
  });
}

test('the same thing under the same name is still recognised as the same', () => {
  const to = withData(sender());
  to.importFile('taskforce', file('taskforce'));
  const s = to.disk();
  assert.equal(s.customUnits.length, 2);
  assert.equal(s.taskForces[1].units[0].unitId, 'custom_1');
  assert.ok(!notesShown(to));
});
test('a changed unit in a shared faction is kept beside mine, inside the same faction', () => {
  const to = withData(sender()), d = file('faction');
  d.customUnits[0].speed = 11;
  to.importFile('faction', d);
  const s = to.disk();
  assert.deepEqual(names(s.customUnits), ["Boyz 'n' Co", 'Trukk', "Boyz 'n' Co (imported)"]);
  assert.deepEqual([s.customUnits[0].speed, s.customUnits[2].speed], [4, 11]);
  assert.equal(s.customUnits[2].faction, 'fac_1');
  assert.equal(s.customFactions.length, 1);
});
test('a recoloured copy of the same faction stays one faction, and says whose look was kept', () => {
  const to = withData(sender()), d = file('faction');
  d.customFactions[0].color = '#0000ff';
  to.importFile('faction', d);
  assert.deepEqual(to.disk().customFactions.map(f => f.color), ['#aa0000']);
  assert.match(notes(to), /kept yours/i);
});
test('three versions of one unit get three names', () => {
  const to = withData(sender());
  for (const speed of [11, 12, 11]) { const d = file('faction'); d.customUnits[0].speed = speed; to.importFile('faction', d); }
  assert.deepEqual(names(to.disk().customUnits), ["Boyz 'n' Co", 'Trukk', "Boyz 'n' Co (imported)", "Boyz 'n' Co (imported 2)"]);
});
test('things the sender told apart arrive apart: same-named factions, and names differing only in case', () => {
  const from = sender();
  from.customFactions.push({ id: 'fac_2', name: from.customFactions[0].name, icon: 'star', color: '#123456', description: 'other' });
  from.customUnits.push({ ...from.customUnits[1], id: 'custom_3', name: 'TRUKK', faction: 'fac_1' }, { ...from.customUnits[1], id: 'custom_4', faction: 'fac_2' });
  from.taskForces[0].units.push({ id: 'slot_2', unitId: 'custom_3', role: 'core', unitType: 'unit', quantity: 1 }, { id: 'slot_3', unitId: 'custom_4', role: 'core', unitType: 'unit', quantity: 1 });
  for (let to = boot(), round = 1; round <= 2; round++) {
    to.importFile('selection', file('selection', from));
    const s = to.disk();
    assert.equal(s.customFactions.length, 2);
    assert.deepEqual(names(s.customUnits), ["Boyz 'n' Co", 'Trukk', 'TRUKK', 'Trukk']);
    const [a, b, c] = s.taskForces.at(-1).units.map(u => find(s.customUnits, u.unitId));
    assert.deepEqual([a.name, b.name, find(s.customFactions, c.faction).color], ["Boyz 'n' Co", 'TRUKK', '#123456']);
  }
});
test('a custom trait named like a built-in one is renamed, together with the units that use it', () => {
  const d = file('faction');
  d.customTraits[0].name = 'Stubborn';
  d.customUnits[0].standTraits[0][0] = 'Stubborn';
  const to = boot();
  to.importFile('faction', d);
  const s = to.disk();
  assert.equal(s.customTraits[0].name, 'Stubborn (imported)');
  assert.equal(s.customUnits[0].standTraits[0][0], 'Stubborn (imported)');
});
test('a trait the file uses but does not describe is reported when mine differs', () => {
  const to = withData(rival()), d = file('faction');
  d.customTraits = [];
  to.importFile('faction', d);
  assert.match(notes(to), /Zog&#39;s Luck/);
  assert.match(notes(to), /doesn&#39;t describe|doesn't describe/);
});
test('the faction id stored inside a unit\'s trait follows the faction', () => {
  const d = file('faction');
  d.customUnits[0].standTraits = [['Mob Rule', 1, 'x', 'fac_1']];
  d.customTraits = [{ id: 'tr2', name: 'Mob Rule', cost: 1, description: 'x', type: 'stand', faction: 'fac_1', reqs: [{ type: 'faction', vals: ['fac_1'] }] }];
  const to = withData({ customFactions: [{ id: 'fac_1', name: 'Unrelated', icon: 'flag', color: '#111111' }] });
  to.importFile('faction', d);
  const u = to.disk().customUnits[0];
  assert.equal(u.standTraits[0][3], u.faction);
  assert.notEqual(u.faction, 'fac_1');
});
for (const [kind, code] of [['army', "exportArmy('army_1')"], ['taskforce', "exportTF('tf_1')"], ['force', "exportForce('ef_1')"]]) {
  test(`exporting a ${kind} includes the faction of its tactical asset`, () => {
    const from = sender();
    from.customFactions.push({ id: 'fac_2', name: 'Asset Owners', icon: 'star', color: '#123456' });
    from.customTacticalAssets[0].faction = 'fac_2';
    assert.ok(names(exported(withData(from), code).data.customFactions).includes('Asset Owners'));
  });
}
test('an imported unit can be edited and saved although another faction has one of that name', () => {
  const d = file('faction');
  const to = withData({ customFactions: [{ id: 'fac_mine', name: 'Mine', icon: 'flag', color: '#111111' }], customUnits: [{ ...sample().customUnits[1], id: 'custom_mine', faction: 'fac_mine' }] });
  to.importFile('faction', d);
  const id = to.disk().customUnits.find(u => u.name === 'Trukk' && u.faction !== 'fac_mine').id;
  to.run(`editUnit('${id}')`);
  to.el('b-description').value = 'edited';
  to.run('saveToLibrary()');
  assert.equal(find(to.disk().customUnits, id).description, 'edited');
});
test('an import that fails leaves no notes behind and changes nothing', () => {
  const to = withData(rival()), before = to.disk();
  to.run(`{ const save = saveState; saveState = () => { save(); throw new Error('boom'); }; }`);
  to.importFile('army', file('army'));
  assert.deepEqual(to.disk(), before);
  assert.ok(!notesShown(to));
});

// ------------------------------------------------ first review: migration, noise
const mech = () => structuredClone(require('../factions/mechanicum.json'));
const sizes = app => { const s = app.disk(); return [s.customFactions.length, s.customUnits.length, s.customTraits.length]; };
const withUndoClosed = app => { if (notesShown(app)) app.run("closeModal('modal-import-notes')"); };

test('an old-format file does not grow the collection each time it is imported', () => {
  const oldShapes = {
    'traits without requirements': d => d.customTraits.forEach(t => { delete t.reqs; }),
    'emoji faction icon': d => { d.customFactions[0].icon = '⚙'; },
    'invalid colour': d => { d.customFactions[0].color = 'red'; },
  };
  for (const [what, age] of Object.entries(oldShapes)) {
    const m = mech(); age(m.data);
    // the faction's id is taken by something else, so only content can identify it
    const app = withData({ customFactions: [{ id: m.data.customFactions[0].id, name: 'Unrelated', icon: 'flag', color: '#111111' }] });
    app.importFile(m.kind, structuredClone(m.data));
    const once = sizes(app);
    for (let i = 0; i < 2; i++) app.importFile(m.kind, structuredClone(m.data));
    assert.deepEqual(sizes(app), once, what);
    assert.ok(!notesShown(app), what);
  }
});
test('recolouring a faction the app renamed does not make the next import duplicate it', () => {
  const app = withData({ customFactions: [{ id: 'fac_mine', name: 'MECHANICUM', icon: 'flag', color: '#111111' }] }), m = mech();
  m.data.customFactions[0].name = 'Mechanicum';
  app.importFile(m.kind, structuredClone(m.data));
  const once = sizes(app);
  app.run(`state.customFactions[1].color = '#abcdef'; saveState()`);
  withUndoClosed(app);
  app.importFile(m.kind, structuredClone(m.data));
  assert.deepEqual(sizes(app), once);
  assert.match(notes(app), /kept yours/);
});
test('saving a unit or trait without changing it does not make it a different one', () => {
  const m = mech(), app = boot();
  app.importFile(m.kind, structuredClone(m.data));
  const once = sizes(app), id = app.disk().customUnits[0].id;
  app.run(`state.customUnits.forEach(u => { delete u.role; u.standTraits.forEach(t => { t[2] = 'copied in on save'; }); }); saveState()`);
  app.importFile(m.kind, structuredClone(m.data));
  assert.deepEqual(sizes(app), once);
});
test('capitals in a trait\'s name inside a unit do not make it a different unit', () => {
  const to = withData(sender()), d = file('faction');
  d.customUnits[0].standTraits[0][0] = "ZOG'S LUCK";
  to.importFile('faction', d);
  assert.equal(to.disk().customUnits.length, 2);
});
test('a trait\'s cost or number of copies does make a different unit', () => {
  for (const [index, value] of [[1, 5], [3, 3]]) {
    const to = withData(sender()), d = file('faction');
    d.customUnits[0].standTraits[0][index] = value;
    to.importFile('faction', d);
    assert.equal(to.disk().customUnits.length, 3);
  }
});
const rages = () => {
  const d = sender();
  const rage = (id, type, cost) => ({ id, name: 'Rage', cost, description: type, type, reqs: [], stackable: false });
  d.customTraits = [rage('r1', 'stand', 1), rage('r2', 'weapon', 7)];
  d.customUnits[0].standTraits = [['Rage', 1]];
  d.customUnits[0].weapons[0].traits = [['Rage', 7]];
  return d;
};
test('a stand trait and a weapon trait of one name both arrive, under two names, and stay linked', () => {
  const app = boot();
  for (let i = 0; i < 2; i++) app.importFile('selection', file('selection', rages()));
  const s = app.disk(), u = s.customUnits[0], by = n => s.customTraits.find(t => t.name === n);
  assert.equal(s.customTraits.length, 2);
  assert.notEqual(s.customTraits[0].name, s.customTraits[1].name);
  assert.equal(by(u.standTraits[0][0]).description, 'stand');
  assert.equal(by(u.weapons[0].traits[0][0]).description, 'weapon');
});
test('exporting a unit whose traits already share a name includes both', () => {
  assert.equal(exported(withData(rages()), "exportArmy('army_1')").data.customTraits.length, 2);
});
test('two identical factions in one file do not add anything the second time', () => {
  const from = sender();
  from.customFactions.push({ ...from.customFactions[0], id: 'fac_2' });
  from.customUnits.push({ ...from.customUnits[1], id: 'custom_4', faction: 'fac_2' });
  const app = boot();
  app.importFile('selection', file('selection', from));
  const once = sizes(app);
  app.importFile('selection', file('selection', from));
  assert.deepEqual(sizes(app), once);
});
test('a trait used where its type no longer fits still follows its own definition', () => {
  const to = withData(rival()), d = file('faction');
  d.customTraits[0].type = 'stand';
  to.importFile('faction', d);
  const u = to.disk().customUnits[1];
  assert.equal(u.weapons[0].traits[1][0], u.standTraits[0][0]);
  assert.doesNotMatch(notes(to), /describe\b/);
});
test('the report says how many units came with a faction that was kept apart', () => {
  const to = withData(rival());
  to.importFile('faction', file('faction'));
  assert.match(notes(to), /with its 2 units/);
});
test('the report stops promising Undo once another tab has saved', () => {
  const store = { [KEY]: JSON.stringify({ schemaVersion: 1, ...rival() }) }, a = boot(store), b = boot(store);
  a.importFile('faction', file('faction'));
  assert.notEqual(a.el('import-notes-undo').style.display, 'none');
  b.listeners.storage({ key: KEY, newValue: store[KEY] });
  b.run('saveState()'); b.run("state.customFactions[0].color = '#010101'; saveState()");
  a.listeners.storage({ key: KEY, newValue: store[KEY] });
  assert.equal(a.el('import-notes-undo').style.display, 'none');
});
test('a large collection imports in reasonable time', () => {
  const many = speed => Array.from({ length: 1500 }, (_, i) => ({ ...sample().customUnits[1], id: `custom_${speed}_${i}`, name: `Unit ${i}`, faction: '', speed }));
  const app = withData({ customUnits: many(12) }), started = Date.now();
  app.importFile('selection', { customUnits: many(13) });
  assert.equal(app.disk().customUnits.length, 3000);
  assert.ok(Date.now() - started < 1500, `${Date.now() - started} ms`);
});
