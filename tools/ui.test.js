// Browser checks: trait picking, phone cards, keyboard use and dialogs.
//
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to browser> node --test tools/ui.test.js
//
// See test_page.js for the setup.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { open: openPage, unit, data } = require('./test_page.js');

let page;
const open = async (...args) => (page = await openPage(...args));
beforeEach(() => { page = require('./test_page.js').page; });
const focused = () => page.evaluate(() => { const e = document.activeElement; return e === document.body ? 'BODY' : (e.id || e.getAttribute('onclick') || e.className || e.tagName); });
const openDialogs = () => page.evaluate(() => [...document.querySelectorAll('.modal-bg.open')].map(m => m.id));

// ------------------------------------------------------------------- traits
const traits = () => page.evaluate(() => currentBuilderTraits.map(t => t[0] + (typeof t[3] === 'number' ? ' ' + t[3] : '')).sort());
const pick = name => page.locator('#trait-modal-list .trait-row', { has: page.locator('.trait-row-name', { hasText: name }) }).first();

test('searching in the trait picker keeps everything already chosen', async () => {
  await page.click('[onclick="openTraitPicker(\'stand\')"]');
  await pick('Stubborn').locator('input').check();
  await pick('Horde').locator('input').check();
  await page.fill('#trait-picker-search', 'melee');
  await page.waitForFunction(() => document.querySelectorAll('#trait-modal-list .trait-row').length < 5);
  await pick('Melee Weapons').locator('input').check();
  assert.deepEqual(await traits(), ['Horde', 'Melee Weapons', 'Stubborn']);
  await pick('Melee Weapons').locator('input').uncheck();
  assert.deepEqual(await traits(), ['Horde', 'Stubborn']);
});
test('weapon traits survive a search too', async () => {
  await page.click('[onclick="openTraitPicker(\'weapon\',0)"]');
  await pick('Heavy').locator('input').check();
  await page.fill('#trait-picker-search', 'frag');
  await page.waitForFunction(() => document.querySelectorAll('#trait-modal-list .trait-row').length < 8);
  await pick('Frag').locator('input').check();
  assert.deepEqual(await page.evaluate(() => builderWeapons[0].traits.map(t => t[0]).sort()), ['Frag', 'Heavy']);
});
test('a chosen trait survives being made stackable later', async () => {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Shield Wall', cost: 1, description: 'x', type: 'stand', reqs: [], stackable: true, stackCap: 3 }];
  d.customUnits[0].standTraits = [['Shield Wall', 1, 'x']];   // saved before it was stackable, so no count
  await open(1200, 900, d);
  await page.evaluate(() => { editUnit('custom_1'); openTraitPicker('stand'); });
  await pick('Stubborn').locator('input').check();
  assert.deepEqual(await traits(), ['Shield Wall 1', 'Stubborn']);
});

test('a trait the app has no definition for stays until it is unticked', async () => {
  const d = data();
  d.customUnits[0].standTraits = [["Zog's <Lore>", 2, 'x']];
  await open(1200, 900, d);
  await page.evaluate(() => { editUnit('custom_1'); openTraitPicker('stand'); });
  await pick('Stubborn').locator('input').check();
  assert.deepEqual(await traits(), ['Stubborn', "Zog's <Lore>"]);
  await pick("Zog's <Lore>").locator('input').click();   // the row goes away with it
  assert.deepEqual(await traits(), ['Stubborn']);
});

test('renaming a chosen custom trait from inside the picker keeps it chosen', async () => {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Shield Wall', cost: 1, description: 'x', type: 'both', reqs: [], stackable: false }];
  await open(1200, 900, d);
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Shield Wall').locator('input').check();
  await page.evaluate(() => { openCustomTraitModal(); editCustomTrait('t1'); });
  await page.fill('#ct-name', 'Phalanx'); await page.fill('#ct-cost', '5');
  await page.click('#ct-save-btn');
  await page.keyboard.press('Escape');
  await pick('Stubborn').locator('input').check();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits.map(t => [t[0], t[1]]).sort()), [['Phalanx', 5], ['Stubborn', 1]]);
});

// A number field drops the comma in English Chrome, so 0,5 was saved as 5 and
// every saved unit with the trait changed its points.
const COST = '#ct-cost';
async function editZeal(cost) {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Zeal', cost, description: 'x', type: 'stand', reqs: [] }];
  d.customUnits[0].standTraits = [['Zeal', cost, 'x']];
  await open(1200, 900, d);
  await page.evaluate(() => { openCustomTraitModal(); editCustomTrait('t1'); });
}
const enterCost = async typed => {
  await page.focus(COST);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.keyboard.type(typed);
  await page.click('#ct-save-btn');
};
const savedCosts = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('ls_army_builder'));
  return [s.customTraits[0].cost, s.customUnits[0].standTraits[0][1]];
});
for (const typed of ['0,5', '1,5', '-0,5', '1,000', '1.5.0', '1e1', '1-2', '-', '.', 'two']) {
  test(`a trait cost of "${typed}" is refused, and nothing changes`, async () => {
    await editZeal(2);
    await enterCost(typed);
    assert.equal(await page.textContent(COST + '-err.visible'), 'Enter a number with a dot, like 0.5.');
    assert.equal(await page.inputValue(COST), typed);
    assert.equal(await focused(), 'ct-cost');
    assert.deepEqual(await savedCosts(), [2, 2]);
    await enterCost('0.5');   // corrected in place
    assert.equal(await page.locator(COST + '-err.visible').count(), 0);
    assert.deepEqual(await savedCosts(), [0.5, 0.5]);
  });
}
for (const [typed, cost] of [['0.5', 0.5], ['.5', 0.5], ['-0.5', -0.5], ['+1', 1], [' 3 ', 3], ['1.', 1], ['-2.', -2], ['0', 0], ['', 0]]) {
  test(`a trait cost of "${typed}" is saved as ${cost}`, async () => {
    await editZeal(2);
    await enterCost(typed);
    assert.deepEqual(await savedCosts(), [cost, cost]);
  });
}
// Too small or too large to be written without an "e", which nobody may type
for (const cost of [1e-7, -2.5e-7, 1e21, 0.1 + 0.2]) {
  test(`an imported trait cost of ${cost} survives an edit of something else`, async () => {
    const bundle = { customTraits: [{ id: 't1', name: 'Zeal', cost, description: 'old', type: 'both', reqs: [] }],
      customUnits: [unit('u1', 'Zealots', { standTraits: [['Zeal', cost, 'old']], weapons: [{ name: '', mode: 'gp', type: 'p', range: 10, shots: 2, impact: 1, traits: [['Zeal', cost, 'old']] }] })] };
    await page.click('#tab-data');
    await page.setInputFiles('#import-file', { name: 'x.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'laserstorm-army-builder', kind: 'selection', version: 1, data: bundle })) });
    await page.click('#import-btn:enabled');
    const read = () => page.evaluate(() => {
      const { customTraits: [t], customUnits: [u] } = JSON.parse(localStorage.getItem('ls_army_builder'));
      return { costs: [t.cost, u.standTraits[0][1], u.weapons[0].traits[0][1]], points: calcPoints(u), text: [t.description, u.standTraits[0][2]] };
    });
    const was = await read();
    assert.deepEqual(was.costs, [cost, cost, cost]);
    await page.evaluate(() => { openCustomTraitModal(); editCustomTrait(state.customTraits[0].id); });
    await page.fill('#ct-description', 'new');
    await page.click('#ct-save-btn');
    assert.deepEqual(await read(), { ...was, text: ['new', 'new'] });
    await page.evaluate(() => editCustomTrait(state.customTraits[0].id));
    await enterCost('1e-6');   // typing one is still refused
    assert.equal(await page.locator(COST + '-err.visible').count(), 1);
    assert.deepEqual((await read()).costs, was.costs);
  });
}
test('a unit that came with another cost for a trait keeps it until that cost is changed', async () => {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Zeal', cost: 1, description: 'old', type: 'stand', reqs: [] }];
  d.customUnits[0].standTraits = [['Zeal', 3, 'old']];
  await open(1200, 900, d);
  const read = () => page.evaluate(() => [state.customUnits[0].standTraits[0].slice(0, 3), calcPoints(state.customUnits[0]).unitPts, currentBuilderTraits[0].slice(0, 3)]);
  await page.evaluate(() => { editUnit('custom_1'); openCustomTraitModal(); editCustomTrait('t1'); });
  await page.fill('#ct-name', 'Fervour'); await page.fill('#ct-description', 'new');
  await page.click('#ct-save-btn');
  assert.deepEqual(await read(), [['Fervour', 3, 'new'], 40, ['Fervour', 3, 'new']]);
  await page.evaluate(() => editCustomTrait('t1'));
  await enterCost('2');
  assert.deepEqual(await read(), [['Fervour', 2, 'new'], 30, ['Fervour', 2, 'new']]);
});
test('picking another trait keeps the costs a unit came with', async () => {
  const d = data();
  const trait = (id, name, o) => ({ id, name, cost: 1, description: 'x', type: 'both', reqs: [], stackable: false, ...o });
  d.customTraits = [trait('t1', 'Zeal'), trait('t2', 'Pile', { stackable: true, stackCap: 5 })];
  d.customUnits[0].standTraits = [['Zeal', 3, 'x'], ['Pile', 2, 'x', 3]];
  d.customUnits[0].weapons = [{ name: '', mode: 'gp', type: 'p', range: 10, shots: 2, impact: 1, traits: [['Zeal', 4, 'x'], ['Pile', 2, 'x', 2]] }];
  await open(1200, 900, d);
  const costs = w => page.evaluate(w => Object.fromEntries((w ? builderWeapons[0].traits : currentBuilderTraits).map(t => [t[0], [t[1], t[3] ?? null]])), w);
  await page.evaluate(() => { editUnit('custom_1'); openTraitPicker('stand'); });
  await pick('Stubborn').locator('input').check();
  assert.deepEqual(await costs(false), { Zeal: [3, null], Pile: [2, 3], Stubborn: [1, null] });
  await pick('Zeal').locator('input').uncheck();
  await pick('Zeal').locator('input').check();   // chosen anew: at the trait's own cost
  assert.deepEqual((await costs(false)).Zeal, [1, null]);
  await page.keyboard.press('Escape');
  await page.evaluate(() => openTraitPicker('weapon', 0));
  await pick('Frag').locator('input').check();
  assert.deepEqual(await costs(true), { Zeal: [4, null], Pile: [2, 2], Frag: [0, null] });
});
test('a name refused for one trait is not held against the next one', async () => {
  const d = data();
  d.customTraits = ['Zeal', 'Fury'].map((name, i) => ({ id: 't' + i, name, cost: 1, description: '', type: 'stand', reqs: [] }));
  await open(1200, 900, d);
  await page.evaluate(() => { openCustomTraitModal(); editCustomTrait('t0'); });
  await page.fill('#ct-name', 'Fury');
  await page.click('#ct-save-btn');
  assert.equal(await page.isVisible('#ct-name-err'), true);
  await page.evaluate(() => editCustomTrait('t1'));
  assert.deepEqual([await page.inputValue('#ct-name'), await page.isVisible('#ct-name-err'), await page.getAttribute('#ct-name', 'aria-invalid')], ['Fury', false, null]);
});
test('the trait picker shows what this unit pays for a trait', async () => {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Zeal', cost: 1, description: 'x', type: 'stand', reqs: [] }];
  d.customUnits[0].standTraits = [['Zeal', 3, 'x']];
  await open(1200, 900, d);
  await page.evaluate(() => { editUnit('custom_1'); openTraitPicker('stand'); });
  assert.equal(await pick('Zeal').locator('.trait-cost').textContent(), '+3 pts');
  await pick('Zeal').locator('input').uncheck();   // what it would cost if chosen again
  assert.equal(await pick('Zeal').locator('.trait-cost').textContent(), '+1 pts');
});
test('a trait from a file without a cost can still be edited', async () => {
  await editZeal(undefined);
  assert.equal(await page.inputValue(COST), '0');
  await page.click('#ct-save-btn');
  assert.equal((await savedCosts())[0], 0);
});

// "." is the text Chrome lets through but can't read. Firefox has more: see firefox_fields.js
for (const [what, open_, field, submit, read, kept] of [
  ['army', "openEditArmyModal('army_1')", '#army-points-limit', 'saveArmy()', s => [s.armies[0].name, s.armies[0].pointsLimit], ['Host', 1500]],
  ['task force', "openEditTFModal('tf_1')", '#tf-points-limit', 'createTaskForce()', s => [s.taskForces[0].name, s.taskForces[0].pointsLimit], ['First', 500]],
  ['force', "openEditForceModal('ef_1')", '#force-points-target', 'saveForce()', s => [s.expeditionaryForces[0].name, s.expeditionaryForces[0].pointsTarget], ['Push', 9000]],
  ['trait', "openCustomTraitModal(); editCustomTrait('t1')", '#ct-stackcap', 'saveCustomTrait()', s => [s.customTraits[0].name, s.customTraits[0].stackCap], ['Zeal', 4]],
]) {
  test(`a limit the browser cannot read is refused in the ${what} dialog, and the saved one stays`, async () => {
    const d = data();
    d.armies[0].pointsLimit = 1500; d.taskForces[0].pointsLimit = 500; d.expeditionaryForces[0].pointsTarget = 9000;
    d.customTraits = [{ id: 't1', name: 'Zeal', cost: 1, description: 'x', type: 'stand', reqs: [], stackable: true, stackCap: 4 }];
    await open(1200, 900, d);
    const saved = async () => read(JSON.parse(await page.evaluate(() => localStorage.getItem('ls_army_builder'))));
    const enter = async typed => {
      await page.focus(field);
      await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
      await page.keyboard.type(typed);
      await page.evaluate(submit);
    };
    const shown = () => page.evaluate(f => { const e = document.querySelector(f); return [document.querySelector(f + '-err.visible')?.textContent, e.getAttribute('aria-invalid'), e.getAttribute('aria-describedby'), document.activeElement === e]; }, field);
    await page.evaluate(open_);
    await enter('.');
    assert.deepEqual(await saved(), kept);
    assert.deepEqual(await shown(), ['Enter a whole number, or leave it empty.', 'true', field.slice(1) + '-err', true]);
    await page.evaluate(open_);   // starting again clears the message
    assert.deepEqual((await shown()).slice(0, 3), [undefined, null, null]);
    await enter('.');
    await enter('7');
    assert.deepEqual(await saved(), [kept[0], 7]);
    await page.evaluate(open_);
    await enter('');   // no limit is still a choice
    assert.deepEqual(await saved(), [kept[0], null]);
  });
}

// ------------------------------------- the open unit when its data is replaced
// Undo brought the library back, but the open form kept the undone version, and
// Update Unit then saved that over it.
async function openGuards(ownCost = 3) {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Zeal', cost: 1, description: 'x', type: 'both', reqs: [] }];
  d.customUnits[0] = unit('custom_1', 'Guards', { standTraits: [['Zeal', ownCost, 'x']], weapons: [{ name: '', mode: 'gp', type: 'p', range: 10, shots: 2, impact: 1, traits: [['Zeal', 1, 'x']] }] });
  await open(1200, 900, d);
  await page.evaluate(() => editUnit('custom_1'));
}
const guards = () => page.evaluate(() => { const u = JSON.parse(localStorage.getItem('ls_army_builder')).customUnits.find(u => u.id === 'custom_1'); return u && { speed: u.speed, costs: [u.standTraits[0][1], u.weapons[0].traits[0][1]], points: calcPoints(u).unitPts }; });
const setTrait = (cost, name = 'Zeal') => page.evaluate(([cost, name]) => { openCustomTraitModal(); editCustomTrait('t1'); document.getElementById('ct-name').value = name; document.getElementById('ct-cost').value = cost; saveCustomTrait(); closeModal('modal-custom-trait'); }, [cost, name]);
const undo = () => page.click('#nav-undo-btn');
const update = () => page.click('#b-save-btn');
const offered = () => page.isVisible('#builder-kept');

test('saving after undoing a trait change keeps what undo restored', async () => {
  await openGuards();
  const was = await guards();
  await setTrait('2', 'Fervour');
  assert.equal(await page.evaluate(() => _builderDirty()), false);   // the unit itself wasn't edited
  assert.notDeepEqual(await guards(), was);
  await undo();
  await update();
  assert.deepEqual(await guards(), was);
  assert.equal(await page.evaluate(() => currentBuilderTraits[0][0]), 'Zeal');
  assert.equal(await offered(), false);
});
test('undoing Update Unit puts the open form back too', async () => {
  await openGuards();
  const was = await guards();
  await page.fill('#b-speed', '8');
  await update();
  assert.equal((await guards()).speed, 8);
  await undo();
  assert.equal(await page.inputValue('#b-speed'), '4');
  await update();
  assert.deepEqual(await guards(), was);
});
test('unsaved work on a unit that undo changed is offered back, and never saved over it', async () => {
  await openGuards();
  const was = await guards();
  await page.fill('#b-speed', '8');
  await update();
  await page.fill('#b-speed', '9');
  await undo();
  assert.equal(await page.inputValue('#b-speed'), '4');
  await update();
  assert.deepEqual(await guards(), was);
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-speed'), '9');
  await update();   // it has a name that is taken
  assert.equal(await page.isVisible('#b-name-err'), true);
  assert.deepEqual(await guards(), was);
});
test('unsaved work stays in the form when undo changes only a trait, or something else', async () => {
  await openGuards(1);
  await page.fill('#b-speed', '8');
  await setTrait('2');
  await undo();
  await page.evaluate(() => { state.armies[0].name = 'Other'; saveState(); });
  await undo();
  assert.equal(await page.inputValue('#b-speed'), '8');
  assert.equal(await offered(), false);
  await update();
  const { speed, costs } = await guards();
  assert.deepEqual([speed, costs], [8, [1, 1]]);
});
test('a unit that was never saved gets a trait back at the undone cost', async () => {
  await openGuards();
  await page.evaluate(() => resetBuilder());
  await page.fill('#b-name', 'Newbies');
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Zeal').locator('input').check();
  await page.keyboard.press('Escape');
  await setTrait('2');
  await undo();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits.map(t => t.slice(0, 2))), [['Zeal', 1]]);
  assert.equal(await page.inputValue('#b-name'), 'Newbies');
});
for (const edited of [false, true]) {
  const how = edited ? 'an edited' : 'an unedited';
  test(`${how} open unit is not saved over a restored backup`, async () => {
    await openGuards();
    if (edited) await page.fill('#b-speed', '9');
    const backup = await page.evaluate(() => ({ ...state, customUnits: [{ ...state.customUnits[0], speed: 6 }] }));
    await page.click('#tab-data');
    await page.setInputFiles('#import-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'laserstorm-army-builder', kind: 'full', version: 1, data: backup })) });
    await page.click('#import-btn:enabled'); await page.click('#import-btn');
    await page.click('#tab-builder');
    assert.equal(await page.inputValue('#b-speed'), '6');
    assert.equal(await offered(), edited);
    await update();
    assert.equal((await guards()).speed, 6);
  });
  test(`${how} open unit is not saved over what another tab saved`, async () => {
    await openGuards();
    if (edited) await page.fill('#b-speed', '9');
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.evaluate(() => { state.customUnits[0].speed = 7; saveState(); });
    await page.waitForFunction(() => state.customUnits[0].speed === 7);
    assert.equal(await page.inputValue('#b-speed'), '7');
    assert.equal(await offered(), edited);
    await update();
    assert.equal((await guards()).speed, 7);
  });
}
test('unsaved work that was set aside follows a trait change, and its undo', async () => {
  await openGuards();
  await page.evaluate(() => resetBuilder());
  await page.fill('#b-name', 'Newbies');
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Zeal').locator('input').check();
  await page.keyboard.press('Escape');
  await page.evaluate(() => editUnit('custom_1'));   // sets Newbies aside
  const kept = () => page.evaluate(() => _keptUnits[0].unit.standTraits.map(t => t.slice(0, 2)));
  await setTrait('5', 'Fervour');
  assert.deepEqual(await kept(), [['Fervour', 5]]);
  await undo();
  assert.deepEqual(await kept(), [['Zeal', 1]]);
  await setTrait('5');
  await page.click('[onclick="bringBackUnit()"]');
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Stubborn').locator('input').check();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits.map(t => t.slice(0, 2)).sort()), [['Stubborn', 1], ['Zeal', 5]]);
});
test('a unit that was never saved gets its own trait costs back', async () => {
  await openGuards();
  const saved = await guards();
  await page.evaluate(() => cloneUnit('custom_1'));
  await undo();   // the copy is gone from the library, but still in the form
  await page.evaluate(() => { addWeaponRow(); builderWeapons[1].traits = [['Zeal', 4, 'x']]; renderWeaponRows(); calculateBuilder(); });
  const form = () => page.evaluate(() => [currentBuilderTraits, ...builderWeapons.map(w => w.traits)].map(l => l.filter(t => t[0] === 'Zeal').map(t => t[1])));
  assert.deepEqual(await form(), [[3], [1], [4]]);
  await setTrait('2');
  await setTrait('5');   // a cost changed on purpose reaches everything
  assert.deepEqual(await form(), [[5], [5], [5]]);
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Stubborn').locator('input').check();
  await page.keyboard.press('Escape');
  await undo();
  assert.deepEqual(await form(), [[2], [2], [2]]);
  await undo();
  assert.deepEqual(await form(), [[3], [1], [4]]);
  assert.deepEqual(await guards(), saved);
});
test('a unit set aside gets its own trait costs back', async () => {
  await openGuards();
  await page.evaluate(() => cloneUnit('custom_1'));
  await undo();
  await page.fill('#b-name', 'Newbies');
  await page.evaluate(() => editUnit('custom_1'));
  const kept = () => page.evaluate(() => [_keptUnits[0].unit.standTraits[0][1], _keptUnits[0].unit.weapons[0].traits[0][1]]);
  await setTrait('2');
  assert.deepEqual(await kept(), [2, 2]);
  await undo();
  assert.deepEqual(await kept(), [3, 1]);
});
// Another tab of the same browser changes the data, and this one has taken it over.
async function otherTab(change) {
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.evaluate(change);
  await other.close();
  await page.waitForFunction(() => JSON.stringify(state.customUnits) + JSON.stringify(state.customTraits) + state.armies.length + state.customFactions.length ===
    (s => JSON.stringify(s.customUnits) + JSON.stringify(s.customTraits) + s.armies.length + s.customFactions.length)(JSON.parse(localStorage.getItem('ls_army_builder'))));
}
async function restore(change) {
  const backup = await page.evaluate(() => JSON.parse(JSON.stringify(state)));
  change(backup);
  await page.click('#tab-data');
  await page.setInputFiles('#import-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'laserstorm-army-builder', kind: 'full', version: 1, data: backup })) });
  await page.click('#import-btn:enabled'); await page.click('#import-btn');
}
test('a restore that did not fit in storage leaves the open form alone', async () => {
  await openGuards();
  const was = await guards();
  await page.evaluate(() => { const real = Storage.prototype.setItem; window.free = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = function (k, v) { if (k === 'ls_army_builder' && v.includes('"speed":9')) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
  await restore(b => { b.customUnits[0].speed = 9; });
  assert.match(await page.textContent('#data-import-msg'), /nothing was changed/i);
  await page.evaluate(() => free());
  await page.click('#tab-builder');
  assert.equal(await page.inputValue('#b-speed'), '4');
  await update();
  assert.deepEqual(await guards(), was);
});
test('a saved unit keeps its own trait cost when only the trait comes back', async () => {
  await openGuards();
  const was = await guards();
  await setTrait('3');
  await undo();
  await update();
  assert.deepEqual(await guards(), was);
  await page.evaluate(() => { state.customTraits[0].cost = 3; saveState(); });
  await restore(b => { b.customTraits[0].cost = 1; });
  await page.click('#tab-builder');
  await update();
  assert.deepEqual(await guards(), was);
});
test('the open unit keeps a faction that this page had not listed yet', async () => {
  const faction = () => page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).customUnits[0].faction);
  await openGuards();
  await otherTab(() => { state.customFactions.push({ id: 'fac_new', name: 'New', icon: 'flag', color: '#aa5500' }); state.customUnits[0].faction = 'fac_new'; saveState(); });
  await update();
  assert.equal(await faction(), 'fac_new');
  await page.evaluate(() => _atomicImport(() => importSelection({ customFactions: [{ id: 'fac_2', name: 'Second', icon: 'flag', color: '#aa5500' }], customUnits: [{ ...state.customUnits[0], id: 'u9', name: 'Others', faction: 'fac_2' }] })));
  const others = () => page.evaluate(() => { const u = state.customUnits.find(u => u.name === 'Others'); return [u.id, state.customFactions.find(f => f.id === u.faction)?.name]; });
  await page.evaluate(id => editUnit(id), (await others())[0]);
  await update();
  assert.equal((await others())[1], 'Second');
});
test('the trait picker closes when another tab replaces the unit under it', async () => {
  await openGuards();
  await page.evaluate(() => openTraitPicker('weapon', 0));
  await otherTab(() => { state.armies.push({ id: 'a9', name: 'x', bgCount: 1, armyType: 'tf', taskForceIds: [], battleGroups: [] }); saveState(); });
  assert.equal(await page.isVisible('#modal-traits'), true);   // nothing here changed
  await otherTab(() => { state.customUnits[0].weapons = []; state.customUnits[0].standTraits = [['Stubborn', 1, 'x']]; saveState(); });
  assert.equal(await page.isVisible('#modal-traits'), false);
  await update();
  assert.deepEqual(await page.evaluate(() => state.customUnits[0].standTraits.map(t => t[0])), ['Stubborn']);
});
test('every unit set aside stays until it is dealt with itself', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '7');
  await page.evaluate(() => editUnit('custom_2'));
  await page.fill('#b-speed', '9');
  await page.click('[onclick="bringBackUnit()"]');
  await page.evaluate(() => resetBuilder());
  await page.fill('#b-name', 'Newbies');
  await update();
  assert.deepEqual(await page.evaluate(() => _keptUnits.map(k => k.unit.name).sort()), ['Pact Carrier', 'Pact Rifles']);
});
test('typing goes on when another tab saves something else', async () => {
  await openGuards();
  await page.click('.weapon-builder input[type=text]');
  await page.keyboard.type('Plas');
  await otherTab(() => { state.armies.push({ id: 'a9', name: 'x', bgCount: 1, armyType: 'tf', taskForceIds: [], battleGroups: [] }); saveState(); });
  await page.keyboard.type('ma gun');
  assert.equal(await page.evaluate(() => builderWeapons[0].name), 'Plasma gun');
});
for (const [what, change, left] of [
  ['changed', () => { state.customTraits[0].cost = 4; saveState(); }, [4]],
  ['deleted', () => { state.customTraits = []; saveState(); }, []],
]) {
  test(`a trait another tab ${what} is not saved over, and says why`, async () => {
    await openGuards();
    await page.evaluate(() => { openCustomTraitModal(); editCustomTrait('t1'); });
    await page.fill('#ct-description', 'mine');
    await otherTab(change);
    await page.click('#ct-save-btn');
    assert.deepEqual(await page.evaluate(() => state.customTraits.map(t => t.cost)), left);
    assert.match(await page.textContent('#custom-trait-msg'), new RegExp(`${what} in the meantime\\.`));
    assert.equal(await page.inputValue('#ct-description'), 'mine');
  });
}
test('undoing a trait requirement does not make an untouched unit count as unsaved', async () => {
  await openGuards();
  await page.evaluate(() => { openCustomTraitModal(); editCustomTrait('t1'); setCustomTraitReqPills([{ type: 'role', vals: ['hero'] }]); saveCustomTrait(); closeModal('modal-custom-trait'); });
  assert.deepEqual(await page.evaluate(() => [state.customTraits[0].reqs.length, _builderDirty()]), [1, false]);
  await undo();
  assert.equal(await page.evaluate(() => _builderDirty()), false);
  assert.equal(await offered(), false);
});
// The form holds a unit that is not in the library, with its own costs: 3 for the stand, 4 for the weapon.
async function openUnsaved() {
  await openGuards();
  await setTrait('1');   // stored the way the editor stores it, so undoing by hand gives the same text
  await page.evaluate(() => { state.customUnits[0].weapons[0].traits[0][1] = 4; saveState(); editUnit('custom_1'); deleteCustomUnit('custom_1'); });
  assert.deepEqual(await formCosts(), [3, 4]);
}
const formCosts = () => page.evaluate(() => [currentBuilderTraits, builderWeapons[0].traits].map(l => l.find(t => ['Zeal', 'Fervour'].includes(t[0]))?.[1]));
test('undo takes back the last trait change, also when an earlier one started from the same data', async () => {
  await openUnsaved();
  await setTrait('2'); await setTrait('1'); await setTrait('6');
  await undo();
  assert.deepEqual(await formCosts(), [1, 1]);
  await undo();
  assert.deepEqual(await formCosts(), [2, 2]);
  await undo();
  assert.deepEqual(await formCosts(), [3, 4]);
});
test('undoing other things in between does not lose what a unit paid', async () => {
  await openUnsaved();
  await setTrait('2'); await setTrait('1');
  await page.evaluate(() => { state.armies[0].name = 'Other'; saveState(); });
  await undo(); await undo(); await undo();
  assert.deepEqual(await formCosts(), [3, 4]);
});
test('a trait change from before another tab saved is not taken back later', async () => {
  await openUnsaved();
  await setTrait('2');
  await otherTab(() => { state.customTraits[0].cost = 1; saveState(); });
  await setTrait('6');
  await undo();
  assert.deepEqual(await formCosts(), [1, 1]);
});
for (const [how, aside] of [
  ['a class change', () => { const c = document.getElementById('b-class'); c.value = 'afv'; c.dispatchEvent(new Event('change', { bubbles: true })); }],
  ['another unit', () => editUnit('custom_2')],
]) {
  test(`a unit set aside by ${how} between a trait change and its undo gets its costs back`, async () => {
    await openUnsaved();
    await page.fill('#b-speed', '7');
    await setTrait('2');
    await page.evaluate(aside);
    await undo();
    await page.click('[onclick="bringBackUnit()"]');
    assert.deepEqual(await formCosts(), [3, 4]);
  });
}
test('a unit brought back between a trait change and its undo gets its costs back', async () => {
  await openUnsaved();
  await page.fill('#b-speed', '7');
  await page.evaluate(() => editUnit('custom_2'));
  await setTrait('2');
  await page.click('[onclick="bringBackUnit()"]');
  await undo();
  assert.deepEqual(await formCosts(), [3, 4]);
});
test('a trait picked anew after its cost changed goes back to the list price', async () => {
  await openUnsaved();
  await setTrait('2');
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Zeal').locator('input').uncheck(); await pick('Zeal').locator('input').check();
  await page.keyboard.press('Escape');
  await undo();
  assert.deepEqual(await formCosts(), [1, 4]);
});
test('undoing a rename onto a name the unit already has keeps the two apart', async () => {
  await openUnsaved();
  await page.evaluate(() => { currentBuilderTraits.push(['Fervour', 5, 'y']); calculateBuilder(); });
  await setTrait('2', 'Fervour');
  await undo();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits.map(t => t.slice(0, 3))), [['Zeal', 3, 'x'], ['Fervour', 5, 'y']]);
});
test('unsaved edits stay in the form when undo gives a saved unit its own cost back', async () => {
  await openGuards();
  await page.fill('#b-speed', '7');
  await setTrait('2');
  await undo();
  assert.equal(await page.inputValue('#b-speed'), '7');
  assert.equal(await offered(), false);
  await update();
  const { speed, costs } = await guards();
  assert.deepEqual([speed, costs], [7, [3, 1]]);
});
test('a unit opened after a trait change is still right after its undo', async () => {
  await openGuards();
  const was = await guards();
  await page.evaluate(() => resetBuilder());
  await setTrait('2');
  await page.evaluate(() => { state.armies[0].name = 'Other'; saveState(); });
  await undo();   // reads all units anew
  await page.evaluate(() => editUnit('custom_1'));
  await undo();
  await update();
  assert.deepEqual(await guards(), was);
});
test('the faction list of the builder follows undo and imports', async () => {
  await openGuards();
  const listed = () => page.evaluate(() => [...document.getElementById('b-faction').options].map(o => o.text));
  await page.evaluate(() => { state.customFactions.push({ id: 'fac_n', name: 'Newcomers', icon: 'flag', color: '#aa5500' }); saveState(); rebuildFactionSelect('fac_n'); });
  await undo();
  assert.ok(!(await listed()).includes('Newcomers'));
  await update();
  assert.equal(await page.evaluate(() => state.customUnits[0].faction), '');
  await page.click('#tab-data');
  await page.evaluate(() => _atomicImport(() => importFaction({ customFactions: [{ id: 'fac_i', name: 'Imported', icon: 'flag', color: '#aa5500' }], customUnits: [], customTraits: [] })));
  await page.click('#tab-builder');
  assert.ok((await listed()).includes('Imported'));
});
test('another class for a saved unit counts as unsaved work', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { resetBuilder(); document.getElementById('b-name').value = 'Plain'; saveToLibrary(); });
  await page.selectOption('#b-class', 'afv');
  assert.equal(await page.evaluate(() => _builderDirty()), true);
});
test('undo reaches two units that were saved from one form', async () => {
  await openGuards(1);
  const was = await guards();
  await page.fill('#b-name', 'Second');
  await page.click('#b-new-btn');
  await setTrait('5');
  await page.evaluate(() => editUnit('custom_1'));
  await undo();
  await update();
  assert.deepEqual(await guards(), was);
  assert.deepEqual(await page.evaluate(() => state.customUnits.find(u => u.name === 'Second').standTraits[0][1]), 1);
});
for (const edited of [false, true]) {
  test(`a trait picked anew on ${edited ? 'an edited' : 'an unedited'} saved unit still follows undo`, async () => {
    await openGuards();
    const was = await guards();
    if (edited) await page.fill('#b-speed', '7');
    await setTrait('2');
    await page.evaluate(() => openTraitPicker('stand'));
    await pick('Zeal').locator('input').uncheck(); await pick('Zeal').locator('input').check();
    await page.keyboard.press('Escape');
    await undo();
    assert.equal(await page.inputValue('#b-speed'), edited ? '7' : '4');
    assert.equal(await offered(), false);
    await update();
    assert.deepEqual((await guards()).costs, was.costs);
  });
}
test('undoing a trait edit that also takes back another tab\'s version reloads the open unit', async () => {
  await openGuards();
  const was = await guards();
  // As after "use this version": the step below another tab's holds more than the trait
  await setTrait('2');
  await page.evaluate(() => { const s = JSON.parse(_undoStack.at(-1).json); s.customUnits[0].speed = 7; const j = JSON.stringify(s); localStorage.setItem('ls_army_builder', j); loadState(); editUnit('custom_1'); });
  assert.equal(await page.inputValue('#b-speed'), '7');
  await undo();
  assert.equal(await page.inputValue('#b-speed'), '4');
  await update();
  assert.deepEqual(await guards(), was);
});
test('an edited unit gets its own cost back, also after another undo in between', async () => {
  await openGuards();
  await page.evaluate(() => resetBuilder());
  await setTrait('2');
  await page.evaluate(() => { state.armies[0].name = 'Other'; saveState(); });
  await undo();
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '7');
  await undo();
  assert.deepEqual([await page.inputValue('#b-speed'), await offered()], ['7', false]);
  await update();
  const { speed, costs } = await guards();
  assert.deepEqual([speed, costs], [7, [3, 1]]);
});
test('a faction that comes back with undo is chosen again on an unsaved unit', async () => {
  const d = data();
  await open(1200, 900, d);
  await page.fill('#b-name', 'Newbies');
  await page.selectOption('#b-faction', 'fac_1');
  await restore(b => { b.customFactions = []; b.customUnits = []; });
  await undo();
  await page.click('#tab-builder');
  assert.equal(await page.inputValue('#b-faction'), 'fac_1');
  await restore(b => { b.customFactions = []; b.customUnits = []; });
  await page.click('#tab-builder');
  await page.evaluate(() => resetBuilder());
  await undo();
  assert.equal(await page.inputValue('#b-faction'), '');   // not on the next unit
});
test('a stack keeps its count when a trait edit is undone', async () => {
  await openUnsaved();
  await page.evaluate(() => { state.customTraits[0].stackable = true; currentBuilderTraits = [['Zeal', 1]]; calculateBuilder(); });
  await setTrait('2');
  await page.evaluate(() => { openTraitPicker('stand'); });
  await pick('Zeal').getByRole('button', { name: 'More' }).click();
  await page.keyboard.press('Escape');
  await undo();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits.map(t => [t[0], t[1], traitCount(t)])), [['Zeal', 1, 2]]);
});
test('a ticked trait made stackable from inside the picker stays', async () => {
  await openGuards(1);
  await page.evaluate(() => { openTraitPicker('stand'); openCustomTraitModal(); editCustomTrait('t1'); });
  await page.check('#ct-stackable');
  await page.click('#ct-save-btn');
  await page.evaluate(() => closeModal('modal-custom-trait'));
  await pick('Stubborn').locator('input').check();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits.map(t => t[0]).sort()), ['Stubborn', 'Zeal']);
});
test('a unit whose first save was undone is offered back when another is opened', async () => {
  await openGuards();
  await page.evaluate(() => resetBuilder());
  await page.fill('#b-name', 'Newbies');
  await update();
  await undo();
  await page.evaluate(() => editUnit('custom_1'));
  assert.equal(await offered(), true);
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-name'), 'Newbies');
});
test('a description typed after a class change is not lost by bringing the old class back', async () => {
  await openGuards();
  await page.selectOption('#b-class', 'afv');
  await page.fill('#b-description', 'typed later');
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-class'), 'inf');
  assert.equal(await offered(), true);
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-description'), 'typed later');
});
test('undoing a restore gives an unsaved unit its own costs back, even if the backup had the same', async () => {
  await openUnsaved();
  await page.fill('#b-speed', '7');
  await restore(b => { b.customTraits[0].cost = 3; });
  await undo();
  assert.deepEqual(await formCosts(), [3, 4]);
});
test('undoing the first save of a unit leaves its form as a new unit', async () => {
  await openGuards();
  await page.evaluate(() => resetBuilder());
  await page.fill('#b-name', 'Newbies');
  await update();
  await undo();
  assert.equal(await page.isVisible('#b-edit-hint'), false);
  await update();
  assert.equal(await page.evaluate(() => state.customUnits.filter(u => u.name === 'Newbies').length), 1);
});

// Zeal costs this unit 3 on the stand, 4 on weapon 1 and 5 on weapon 2; it lists at 1, then at 2.
// Another undo in between makes the form depend on the library for what the unit paid.
async function openWeapons(second = {}) {
  await openGuards();
  await page.evaluate(second => { const [w] = state.customUnits[0].weapons; w.traits = [['Zeal', 4, 'x']]; state.customUnits[0].weapons.push({ ...w, traits: [['Zeal', 5, 'x']], ...second }); saveState(); resetBuilder(); }, second);
  await setTrait('2');
  await page.evaluate(() => { state.armies[0].name = 'Other'; saveState(); });
  await undo();
  await page.evaluate(() => editUnit('custom_1'));
}
const allCosts = () => page.evaluate(() => [currentBuilderTraits, ...builderWeapons.map(w => w.traits)].map(l => l.filter(t => t[0] === 'Zeal').map(t => t[1])));
const libraryCosts = () => page.evaluate(() => { const u = JSON.parse(localStorage.getItem('ls_army_builder')).customUnits.find(u => u.id === 'custom_1'); return [u.standTraits, ...u.weapons.map(w => w.traits)].map(l => l.map(t => t[1])); });
const repick = async () => {
  await page.evaluate(() => openTraitPicker('weapon', 0));
  if (await pick('Zeal').locator('input').isChecked()) await pick('Zeal').locator('input').uncheck();
  await pick('Zeal').locator('input').check();
  await page.keyboard.press('Escape');
};
for (const [how, second] of [['another', { range: 20 }], ['the same', {}]]) {
  test(`a weapon keeps its own trait cost on undo when ${how} weapon before it was removed`, async () => {
    await openWeapons(second);
    await page.evaluate(() => removeWeapon(0));
    await undo();
    assert.deepEqual(await allCosts(), [[3], [5]]);
    assert.match(await page.textContent('#wtrait-display-0'), /Zeal/);
    await update();
    assert.deepEqual(await libraryCosts(), [[3], [5]]);
  });
}
test('a weapon keeps its own trait cost on undo when it was edited too', async () => {
  await openWeapons();
  await page.evaluate(() => { removeWeapon(0); builderWeapons[0].range = 30; renderWeaponRows(); calculateBuilder(); });
  await undo();
  assert.deepEqual(await allCosts(), [[3], [5]]);
});
test('a new weapon does not get the trait cost of a removed one on undo', async () => {
  await openWeapons();
  await page.evaluate(() => { removeWeapon(0); removeWeapon(0); addWeaponRow(); });
  await repick();
  await undo();
  assert.deepEqual(await allCosts(), [[3], [1]]);
});
test('a weapon is known by its new place once the unit is saved', async () => {
  await openWeapons();
  await undo();   // back to the list price of 1
  await page.evaluate(() => removeWeapon(0));
  await update();
  await setTrait('2');
  await repick();
  await undo();
  assert.deepEqual(await allCosts(), [[3], [5]]);
});
for (const back of ['before', 'after']) {
  test(`a unit set aside with a weapon removed keeps its trait costs, brought back ${back} the undo`, async () => {
    await openWeapons();
    await page.evaluate(() => { removeWeapon(0); editUnit('custom_2'); });
    if (back === 'after') await undo();
    await page.click('[onclick="bringBackUnit()"]');
    if (back === 'before') await undo();
    assert.deepEqual(await allCosts(), [[3], [5]]);
  });
}
test('a trait listed twice keeps both costs on undo', async () => {   // only a file can hold that
  await openWeapons();
  await undo();
  await page.evaluate(() => { state.customUnits[0].weapons[0].traits = [['Zeal', 3, 'x'], ['Zeal', 5, 'x']]; saveState(); resetBuilder(); });
  await setTrait('2');
  await page.evaluate(() => { state.armies[0].name = 'Other'; saveState(); });
  await undo();
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '7');
  await undo();
  assert.deepEqual((await allCosts())[1], [3, 5]);
});
test('a trait keeps its own cost on undo when another one was added before it', async () => {
  await openWeapons();
  await page.evaluate(() => { currentBuilderTraits.unshift(['Stubborn', 1, 'y']); calculateBuilder(); });
  await undo();
  assert.deepEqual((await allCosts())[0], [3]);
});
test('the weapons on screen follow undo', async () => {
  await openGuards();
  await setTrait('2', 'Fervour');
  assert.match(await page.textContent('#wtrait-display-0'), /Fervour/);
  await undo();
  assert.match(await page.textContent('#wtrait-display-0'), /Zeal/);
});
test('undo keeps everything a trait entry holds', async () => {
  await openUnsaved();
  await page.evaluate(() => { currentBuilderTraits = [['Zeal', 3, 'x', null, { unitTrait: true }]]; calculateBuilder(); });
  await setTrait('2');
  await undo();
  assert.deepEqual(await page.evaluate(() => currentBuilderTraits), [['Zeal', 3, 'x', null, { unitTrait: true }]]);
});
const withoutFactions = b => { b.customFactions = []; b.customUnits.forEach(u => { u.faction = ''; }); };
async function openPactDraft() {   // unsaved, in a faction that is then gone
  await open(1200, 900, data());
  await page.fill('#b-name', 'Newbies');
  await page.selectOption('#b-faction', 'fac_1');
  await restore(withoutFactions);
  await page.click('#tab-builder');
}
test('No Faction chosen by hand stays when undo brings the old faction back', async () => {
  await openPactDraft();
  await page.selectOption('#b-faction', 'swarm');
  await page.selectOption('#b-faction', '');
  await undo();
  assert.equal(await page.inputValue('#b-faction'), '');
});
test('a unit set aside while its faction is gone still has it after undo', async () => {
  await openPactDraft();
  await page.evaluate(() => editUnit('custom_2'));
  await undo();
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-faction'), 'fac_1');
});
test('a faction chosen after a class change is not lost by bringing the old class back', async () => {
  await openGuards();
  await page.selectOption('#b-class', 'afv');
  await page.selectOption('#b-faction', 'swarm');
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await offered(), true);
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-faction'), 'swarm');
});
// Brought back first and saved then: the draft must not go over the version that replaced its unit.
test('a unit set aside is not saved over a restored backup', async () => {
  await openGuards();
  await page.fill('#b-speed', '9');
  await page.evaluate(() => editUnit('custom_2'));
  await restore(b => { b.customUnits[0].speed = 6; });
  await page.click('#tab-builder');
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-speed'), '9');
  await update();
  assert.equal((await guards()).speed, 6);
});
test('unsaved work that undo set aside is not saved over what came back', async () => {
  await openGuards();
  await page.fill('#b-speed', '8');
  await update();
  await page.fill('#b-speed', '9');
  await undo();
  await page.click('[onclick="bringBackUnit()"]');
  assert.equal(await page.inputValue('#b-speed'), '9');
  await update();
  assert.equal((await guards()).speed, 4);
});

// Guards pay 3 (with their own text) and 4 for a trait that lists at 1.
async function openOwn() {
  await openGuards();
  await page.addInitScript(() => window.addEventListener('storage', e => { if (window.busy) e.stopImmediatePropagation(); }));   // before the app's own
  await page.reload();
  await page.evaluate(() => { const u = state.customUnits[0]; u.standTraits = [['Zeal', 3, 'own text']]; u.weapons[0].traits = [['Zeal', 4, 'x']]; saveState(); resetBuilder(); });
}
const openDraft = async () => { await openOwn(); await page.evaluate(() => { editUnit('custom_1'); deleteCustomUnit('custom_1'); }); };
const formTraits = () => page.evaluate(() => [currentBuilderTraits, ...builderWeapons.map(w => w.traits)].map(l => l.filter(t => t[0] === 'Zeal').map(t => t.slice(1, 3).join(' ')).join()));
const OWN = ['3 own text', '4 x'];
const armyChange = () => page.evaluate(() => { state.armies[0].name = 'Mine'; saveState(); });
const other = async () => { await armyChange(); await undo(); };   // a change made and taken back: all units are read anew
// Another tab saves before this one hears of it, this one changes something too, and the user keeps this version.
async function conflict(theirs, mine, full = false) {
  await page.evaluate(() => { window.busy = true; });
  const tab = await page.context().newPage();
  await tab.goto(page.url());
  await tab.evaluate(theirs);
  await tab.close();
  await mine();
  await page.evaluate(() => { window.busy = false; });
  await page.click('#unsaved-use'); await page.click('#unsaved-use');   // it asks first
  assert.equal(await page.isVisible('#unsaved-banner'), full);
}
const repickStand = async () => {
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Zeal').locator('input').uncheck(); await pick('Zeal').locator('input').check();
  await page.keyboard.press('Escape');
};
const theirPrice = () => { state.customTraits[0].cost = 3; state.customTraits[0].description = 'theirs'; saveState(); };
const bringBack = () => page.click('[onclick="bringBackUnit()"]');
test('a unit keeps its own cost through another tab\'s version whose list price is the same', async () => {
  await openDraft();
  await conflict(theirPrice, armyChange);
  await undo();   // their version
  assert.deepEqual(await formCosts(), [3, 4]);
  await undo();   // back to where this tab began
  assert.deepEqual(await formTraits(), OWN);
  await update();
  assert.deepEqual((await page.evaluate(() => state.customUnits.at(-1).standTraits[0])).slice(0, 3), ['Zeal', 3, 'own text']);
});
test('a unit at the list price follows another tab\'s version, and back', async () => {
  await openDraft();
  await page.evaluate(() => { currentBuilderTraits = [['Zeal', 1, 'x']]; calculateBuilder(); });
  await conflict(theirPrice, armyChange);
  await undo();
  assert.deepEqual(await formTraits(), ['3 theirs', '4 theirs']);
  await undo();
  assert.deepEqual(await formTraits(), ['1 x', '4 x']);
});
test('a trait picked anew in another tab\'s version has the list price after the next undo', async () => {
  await openDraft();
  await conflict(theirPrice, armyChange);
  await undo();
  await repickStand();
  await undo();
  assert.deepEqual(await formTraits(), ['1 x', '4 x']);
});
test('a unit set aside keeps its own cost through another tab\'s version', async () => {
  await openOwn();
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '7');
  await page.evaluate(() => editUnit('custom_2'));
  await conflict(theirPrice, armyChange);
  await undo(); await undo();
  await bringBack();
  assert.deepEqual(await formTraits(), OWN);
});
test('trait edits on both sides of a conflict are each taken back', async () => {
  await openDraft();
  await conflict(() => { state.armies[0].name = 'Theirs'; saveState(); }, async () => { await setTrait('2'); await setTrait('6'); });
  await undo();   // their version, which never had either edit
  assert.deepEqual(await formTraits(), OWN);
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
  await undo();
  assert.deepEqual(await formTraits(), OWN);
});
for (const [what, before, mine] of [
  ['a trait edit before a conflict', async () => {}, async () => { await setTrait('2'); await repickStand(); }],
  ['a trait edit', async () => { await armyChange(); await setTrait('2'); await repickStand(); await undo(); }, null],
]) {
  test(`a trait picked anew after ${what} has the list price again after two undos`, async () => {
    await openDraft();
    await before();
    if (mine) { await conflict(() => { state.armies[0].name = 'Theirs'; saveState(); }, mine); await undo(); }
    await undo();
    assert.deepEqual(await formTraits(), ['1 x', '4 x']);
  });
}
test('undoing a restore still gives own costs back with another tab\'s version in between', async () => {
  await openDraft();
  await restore(b => { b.customTraits[0].cost = 3; b.customTraits[0].description = 'backup'; });
  await conflict(() => { state.customTraits[0].cost = 5; saveState(); }, async () => { await armyChange(); await undo(); });
  await undo();   // their version
  await undo();   // the restore
  assert.deepEqual(await formTraits(), OWN);
});
test('a trait edit the other tab knew stays in its version', async () => {
  await openDraft();
  await setTrait('2');
  await conflict(() => { state.customTraits[0].cost = 1; saveState(); }, armyChange);
  await undo();
  assert.deepEqual(await formTraits(), ['1 x', '1 x']);
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
  await undo();
  assert.deepEqual(await formTraits(), OWN);
});
const theirArmy = () => { state.armies[0].name = 'Theirs'; saveState(); };
test('saving right after going back to another tab\'s version stores what the unit paid there', async () => {
  await openDraft();
  await conflict(theirArmy, () => setTrait('2'));
  await undo();
  await update();
  assert.deepEqual(await page.evaluate(() => { const u = JSON.parse(localStorage.getItem('ls_army_builder')).customUnits.at(-1); return [u.standTraits[0].slice(1, 3), u.weapons[0].traits[0][1]]; }), [[3, 'own text'], 4]);
});
test('a price another tab set reaches only what a unit pays by the list, also after an edit it never had', async () => {
  await openDraft();
  await page.evaluate(() => { currentBuilderTraits = [['Zeal', 1, 'x']]; calculateBuilder(); });
  await conflict(() => { state.customTraits[0].cost = 5; saveState(); }, async () => { await setTrait('2'); await armyChange(); });
  await undo();
  assert.deepEqual(await formTraits(), ['5 x', '4 x']);
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
  await undo();
  assert.deepEqual(await formTraits(), ['1 x', '4 x']);
});
test('a trait picked between two edits another tab never had follows its price', async () => {
  await openDraft();
  await conflict(() => { state.customTraits[0].cost = 5; saveState(); }, async () => { await setTrait('2'); await repickStand(); await setTrait('6'); });
  await undo();
  assert.deepEqual(await formTraits(), ['5 x', '4 x']);
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
});
test('only edits the other tab never had are taken back with its version', async () => {
  await openDraft();
  await setTrait('2');
  await conflict(theirArmy, () => setTrait('6'));
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
  await undo(); await undo();
  assert.deepEqual(await formTraits(), OWN);
});
for (const [what, before] of [
  ['a failed import', () => page.evaluate(() => { try { _atomicImport(() => { state.armies[0].name = 'Imported'; saveState(); throw new Error('no'); }); } catch (e) {} })],
  ['taking over another tab\'s version', () => otherTab(() => { state.armies.push({ ...state.armies[0], id: 'army_9' }); saveState(); })],
]) {
  test(`edits the other tab never had are still known after ${what}`, async () => {
    await openDraft();
    await before();
    await conflict(theirArmy, () => setTrait('2'));
    await undo();
    assert.deepEqual(await formTraits(), OWN);
  });
}
test('an edit the other tab knew stays in its version, also after a failed import', async () => {
  await openDraft();
  await setTrait('2');
  await page.evaluate(() => { try { _atomicImport(() => { state.armies[0].name = 'Imported'; saveState(); throw new Error('no'); }); } catch (e) {} });
  await conflict(theirArmy, armyChange);
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
});
test('a count chosen after an edit another tab never had stays', async () => {
  await openDraft();
  await page.evaluate(() => { state.customTraits[0].stackable = true; currentBuilderTraits = [['Zeal', 3, 'own text', 1]]; calculateBuilder(); saveState(); });
  await conflict(theirArmy, async () => {
    await setTrait('2');
    await page.evaluate(() => openTraitPicker('stand'));
    await pick('Zeal').getByRole('button', { name: 'More' }).click();
    await page.keyboard.press('Escape');
  });
  await undo();
  assert.deepEqual(await page.evaluate(() => [currentBuilderTraits[0][1], traitCount(currentBuilderTraits[0])]), [3, 2]);
});
test('an undo during a conflict does not take back edits the other tab has', async () => {
  await openDraft();
  await setTrait('2');
  await armyChange();
  await conflict(() => { state.armies.push({ ...state.armies[0], id: 'army_9' }); saveState(); }, undo);
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
});
test('unsaved typing in a saved unit goes on in another tab\'s version, at its own costs', async () => {
  await openOwn();
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '7');
  await conflict(theirArmy, () => setTrait('2'));
  await undo();
  assert.deepEqual([await formTraits(), await page.inputValue('#b-speed'), await offered()], [OWN, '7', false]);
});
test('a clone keeps the own costs of its original when both it and a trait edit are undone', async () => {
  await openOwn();
  await setTrait('2');
  await page.evaluate(() => cloneUnit('custom_1'));
  await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
  await undo();
  assert.deepEqual(await formTraits(), OWN);
});
// A second trait, Bold, lists at 1; the unsaved unit pays that for it.
async function openTwoTraits() {
  await openDraft();
  await page.evaluate(() => { state.customTraits.push({ ...state.customTraits[0], id: 't2', name: 'Bold' }); saveState(); currentBuilderTraits = [['Zeal', 3, 'own text'], ['Bold', 1, 'x']]; calculateBuilder(); });
}
const setBold = cost => page.evaluate(cost => { openCustomTraitModal(); editCustomTrait('t2'); document.getElementById('ct-cost').value = cost; saveCustomTrait(); closeModal('modal-custom-trait'); }, cost);
const zealBold = () => page.evaluate(() => ['Zeal', 'Bold'].map(n => currentBuilderTraits.find(t => t[0] === n)[1]));
const theirBold = cost => new Function(`state.customTraits[1].cost = ${cost}; saveState();`);
const pickBold = async () => {
  await page.evaluate(() => openTraitPicker('stand'));
  await pick('Bold').locator('input').uncheck(); await pick('Bold').locator('input').check();
  await page.keyboard.press('Escape');
};
test('edits of two traits during a conflict are taken back one by one', async () => {
  await openTwoTraits();
  await conflict(theirBold(2), async () => { await setTrait('5'); await setBold('7'); });
  await undo();
  assert.deepEqual(await zealBold(), [3, 2]);
  await undo();   // only the edit of Bold
  assert.deepEqual(await zealBold(), [5, 1]);
  await undo();
  assert.deepEqual(await zealBold(), [3, 1]);
});
test('a trait picked after a restore has the list price from before it, with another tab\'s version in between', async () => {
  await openTwoTraits();
  await restore(b => { b.customTraits[1].cost = 4; });
  await page.click('#tab-builder');
  await pickBold();
  await conflict(theirBold(7), other);
  await undo();
  assert.deepEqual(await zealBold(), [3, 7]);
  await undo();
  assert.deepEqual(await zealBold(), [3, 1]);
});
test('two versions of another tab are each followed on the way back', async () => {
  await openTwoTraits();
  await page.evaluate(() => { const real = Storage.prototype.setItem; window.free = () => { Storage.prototype.setItem = real; }; });
  await conflict(theirBold(2), async () => {
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await armyChange();
  }, true);
  await conflict(theirBold(7), () => page.evaluate(() => { free(); _showUnsavedNotice(); }));   // as the event it missed would
  await undo();
  assert.deepEqual(await zealBold(), [3, 7]);
  await undo();
  assert.deepEqual(await zealBold(), [3, 2]);
  await undo();
  assert.deepEqual(await zealBold(), [3, 1]);
});
test('an edit made after an undo during a conflict is one the other tab never had', async () => {
  await openTwoTraits();
  await setBold('2');
  await conflict(theirBold(4), async () => { await armyChange(); await undo(); await undo(); await setTrait('5'); });
  await undo();
  assert.deepEqual(await zealBold(), [3, 4]);
  await undo();
  assert.deepEqual(await zealBold(), [3, 1]);
});
test('an edit followed by more than 30 changes during a conflict is still one the other tab never had', async () => {
  await openDraft();
  await conflict(theirArmy, async () => {
    await page.evaluate(() => { for (let i = 0; i < 20; i++) { state.armies[0].name = 'a' + i; saveState(); } });
    await setTrait('2');
    await page.evaluate(() => { for (let i = 0; i < 15; i++) { state.armies[0].name = 'b' + i; saveState(); } });
  });
  await undo();
  assert.deepEqual(await formTraits(), OWN);
});
const saveNew = async () => { await page.fill('#b-name', 'Second'); await page.click('#b-new-btn'); };
for (const [how, between] of [
  ['nothing', async () => {}],
  ['another undo', other],
  ['two undos', async () => { await other(); await other(); }],
  ['an import that did not fit', () => page.evaluate(() => { try { _atomicImport(() => { state.armies[0].name = 'Imported'; saveState(); throw new Error('no'); }); } catch (e) {} })],
  ['a unit deleted and brought back', async () => { await page.evaluate(() => deleteCustomUnit('custom_1')); await undo(); }],
]) {
  test(`a copy whose saving was undone gets its costs back, with ${how} after the trait edit`, async () => {
    await openOwn();
    await setTrait('2');
    await between();
    await page.evaluate(() => editUnit('custom_1'));
    await saveNew();
    await undo();
    assert.deepEqual(await formTraits(), ['2 x', '2 x']);
    await undo();
    assert.deepEqual(await formTraits(), OWN);
    await update();
    assert.deepEqual(await page.evaluate(() => state.customUnits.find(u => u.name === 'Second').standTraits[0].slice(0, 3)), ['Zeal', 3, 'own text']);
  });
}
test('a copy without the first weapon gets the costs of the others back', async () => {
  await openWeapons();   // 3, 4 and 5, at 2 now, and read anew
  await page.evaluate(() => removeWeapon(0));
  await saveNew();
  await undo(); await undo();
  assert.deepEqual(await allCosts(), [[3], [5]]);
});
test('a copy gets back what it paid before each of two trait edits', async () => {
  await openOwn();
  await setTrait('2'); await setTrait('6');
  await other();
  await page.evaluate(() => editUnit('custom_1'));
  await saveNew();
  await undo(); await undo();
  assert.deepEqual(await formTraits(), ['2 x', '2 x']);
  await undo();
  assert.deepEqual(await formTraits(), OWN);
});
test('a copy gets its costs back when a later trait edit was undone before', async () => {
  await openOwn();
  await setTrait('2'); await setTrait('6'); await undo();
  await other();
  await page.evaluate(() => editUnit('custom_1'));
  await saveNew();
  await undo(); await undo();
  assert.deepEqual(await formTraits(), OWN);
});
test('a copy set aside gets its costs back', async () => {
  await openOwn();
  await setTrait('2');
  await other();
  await page.evaluate(() => editUnit('custom_1'));
  await saveNew();
  await undo();
  await page.evaluate(() => editUnit('custom_2'));
  await undo();
  await bringBack();
  assert.deepEqual(await formTraits(), OWN);
});
test('a trait picked anew on a copy has the list price after undo', async () => {
  await openOwn();
  await setTrait('2');
  await other();
  await page.evaluate(() => editUnit('custom_1'));
  await repickStand();
  await saveNew();
  await undo(); await undo();
  assert.deepEqual(await formTraits(), ['1 x', '4 x']);
});

// -------------------------------------------------------------- phone cards
for (const width of [320, 361, 375, 390, 414, 640]) {
  test(`every value on a mechanized card is readable at ${width}px`, async () => {
    await open(width, 800, data());
    await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
    // measure the boxes: an inline value never reports its own overflow
    const cut = await page.evaluate(() => [...document.querySelectorAll('#page-armies .mech-half :is(.unit-name,.stat)')]
      .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className + ': ' + e.textContent));
    assert.deepEqual(cut, []);
    assert.equal(await page.locator('#page-armies .mech-half').count(), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page scrolls sideways');
  });
}
// As in the version before the filter for Firefox: these can't be told from what was meant
for (const [typed, target] of [['1,500', 1500], ['2,5', 25], ['1.500', 1], ['1e3', 1], ['-500', null]]) {
  test(`typing "${typed}" as a target in Chrome still means ${target}`, async () => {
    const d = data(); d.armies[0].pointsLimit = 2000;
    await open(1200, 900, d);
    await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
    await page.focus('[onchange^=setArmyPtsLimit]');
    await page.keyboard.press('Control+a'); await page.keyboard.type(typed); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).armies[0].pointsLimit), target);
  });
}
for (const width of [641, 700, 750, 844, 932, 1024, 1179, 1180]) {   // phones on their side, small tablets
  test(`the header is one line at ${width}px, with everything in reach`, async () => {
    await open(width, 390, data());
    await page.evaluate(() => { state.armies[0].name = 'Changed'; saveState(); });   // shows Undo
    for (const tab of ['builder', 'forces', 'data']) {   // the first, the longest and the last
      await page.click('#tab-' + tab);
      await page.waitForTimeout(400);   // the label opens slowly
      const r = await page.evaluate(id => {
        const box = q => document.querySelector(q).getBoundingClientRect(), strip = box('.nav-tabs'), tab = box(id);
        return { height: box('nav').height, brand: box('.nav-brand').width, right: Math.max(box('#nav-undo-btn').right, box('.nav-buy-link').right),
          tabShown: tab.left >= strip.left - 1 && tab.right <= strip.right + 1, apart: strip.right <= box('#nav-undo-btn').left + 1 && box('#nav-undo-btn').right + 6 <= box('.nav-buy-link').left };
      }, '#tab-' + tab);
      assert.ok(r.height < 56, `${tab}: ${r.height}px high`);
      assert.ok(r.brand >= 80 && r.right <= width && r.tabShown && r.apart, tab + JSON.stringify(r));
    }
  });
}
test('mechanized cards stay side by side on a wide screen', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  const [a, b] = await page.locator('#page-armies .mech-half').evaluateAll(l => l.map(e => e.getBoundingClientRect().top));
  assert.equal(a, b);
});

// -------------------------------------------------------------------- print
// Prints groups filled as told into a window of its own; print() itself does nothing.
async function printed(groups, { mode = 'custom', force = false, paper = 'letter' } = {}) {
  const d = data(), entry = i => ({ id: 'e' + i, unitId: 'std_reg_inf', unitType: 'unit', qty: 1 });
  d.armies[1] = { ...d.armies[1], bgCount: groups.length, bgIconMode: mode,
    battleGroups: groups.map((g, i) => ({ id: 'bg' + i, name: 'Group ' + 'ABCDE'[i], symbol: 'flag', entries: g.units ? [entry(i)] : [], ...g.more })) };
  d.expeditionaryForces[0].armyGroups[0].armyIds = ['army_2', 'army_2b'];
  d.armies.push({ ...d.armies[1], id: 'army_2b', name: 'Second' });
  await page.context().addInitScript(() => { window.print = () => {}; });
  await open(1200, 900, d);
  const [sheet] = await Promise.all([page.context().waitForEvent('page'), page.evaluate(([force, paper]) => {
    const real = window.open;
    window.open = (...a) => { const w = real.apply(window, a); w.print = () => {}; return w; };
    force ? printForce('ef_1', paper, 'color') : printArmy('army_2', paper, 'color');
  }, [force, paper])]);
  await sheet.waitForSelector('.print-page');
  const pages = await sheet.locator('.print-page').evaluateAll(l => l.map(e => e.innerText.replace(/\s+/g, ' ')));
  await sheet.close();
  return pages;
}
const groupPages = pages => pages.map(p => /^(Group [A-E]) /i.exec(p)?.[1].toUpperCase()).filter(Boolean);
test('a battle group with nothing in it gets no page of its own, but stays in the overview', async () => {
  const pages = await printed([{ units: true }, {}, { units: true }, { more: { notes: '  ' } }]);
  assert.deepEqual(groupPages(pages), ['GROUP A', 'GROUP C']);
  assert.equal(pages.length, 3);
  for (const name of ['Group A', 'Group B', 'Group C', 'Group D']) assert.match(pages[0], new RegExp(name, 'i'));
  assert.match(pages[0], /Group B 0 units · 0 pts/i);
});
test('an empty battle group with notes keeps its page', async () => {
  const pages = await printed([{ more: { notes: 'Reserve: arrives turn 3' } }, {}], { paper: 'a4' });
  assert.deepEqual(groupPages(pages), ['GROUP A']);
  assert.match(pages[1], /Reserve: arrives turn 3/);
});
for (const [mode, sign] of [['roman', 'III'], ['numbers', '3'], ['letters', 'C'], ['greek', 'γ']]) {
  test(`a battle group keeps its own sign (${mode}) when the one before it is left out`, async () => {
    const pages = await printed([{ units: true }, {}, { units: true }], { mode });
    assert.deepEqual(groupPages(pages), ['GROUP A', 'GROUP C']);
    assert.match(pages[2], new RegExp(`^Group C 1 unit · \\d+ pts ${sign} `, 'i'));
  });
}
test('a force leaves them out too, and an army with nothing prints its overview only', async () => {
  assert.deepEqual(groupPages(await printed([{ units: true }, {}], { force: true })), ['GROUP A', 'GROUP A']);
  assert.equal((await printed([{}, {}, {}])).length, 1);
});

// ------------------------------------------------- moving units between groups
// Five of one unit in a task force: 2 in group One, 1 in Two, 2 free. A second unit is all in One.
async function openSplit() {
  const d = data();
  d.taskForces[0].units = [{ id: 'slot_1', unitId: 'std_reg_inf', role: 'core', unitType: 'unit', quantity: 5 }, { id: 'slot_2', unitId: 'custom_1', role: 'core', unitType: 'unit', quantity: 1 }];
  const e = (id, slotId, qty) => ({ id, tfId: 'tf_1', slotId, qty });
  d.armies = [{ ...d.armies[0], battleGroups: [{ id: 'g1', name: 'One', symbol: 'skull', entries: [e('e1', 'slot_1', 2), e('e2', 'slot_2', 1)] }, { id: 'g2', name: 'Two', symbol: 'star', entries: [e('e3', 'slot_1', 1)] }, { id: 'g3', name: 'Three', symbol: 'flag', entries: [] }] }];
  d.expeditionaryForces = [];
  await open(1200, 900, d);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
}
const groups = () => page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).armies[0].battleGroups.map(g => g.entries.map(e => [e.slotId, e.qty])));
const deployed = () => page.evaluate(() => armyDeployedPoints(state.armies[0]));
const inGroup = async (id, open_) => { await page.evaluate(id => selectBGTab('army_1', id), id); await page.locator(`[onclick^="${open_}("]`).filter({ visible: true }).first().click(); };
for (const [how, add] of [
  ['Add Unit', async () => {
    await inGroup('g2', 'openArmyBGUnitModal');
    const row = page.locator('#bg-unit-list [role=button]');
    assert.equal(await row.count(), 1);
    assert.match(await row.textContent(), /adds 2/);
    assert.match(await row.textContent(), /1 already here/);
    await row.click();
    await page.click('#bg-unit-confirm-btn');
  }],
  ['Add Task Force', async () => {
    await inGroup('g2', 'openBGTFModal');
    await page.locator('#bg-tf-list [role=button]').click();
    await page.click('#bg-tf-confirm-btn');
  }],
]) {
  test(`${how} brings free units into a group that already has some of them`, async () => {
    await openSplit();
    const before = await deployed();
    await add();
    assert.deepEqual(await groups(), [[['slot_1', 2], ['slot_2', 1]], [['slot_1', 3]], []]);
    const each = await page.evaluate(() => slotPointValue({ ...state.taskForces[0].units[0], quantity: 1 }));
    assert.equal(await deployed(), before + 2 * each);
    await page.click('#nav-undo-btn');
    assert.deepEqual([(await groups())[1], await deployed()], [[['slot_1', 1]], before]);
  });
}
// Drawn once with the change, so whatever the page remembers is about that version
for (const [what, change] of [
  ['a unit', () => { state.customUnits[0].name = 'Changed'; }],
  ['its points', () => { state.customUnits[0].saveNumber = 3; state.customUnits[0].aim = 3; }],
  ['who is in a group', () => { state.armies[0].battleGroups[0].entries.shift(); }],
]) {
  test(`the army page is right again after undoing a change of ${what}`, async () => {
    await openSplit();
    const shown = () => page.evaluate(() => [document.getElementById('page-armies').innerText, armyDeployedPoints(state.armies[0]), slotAssignedQty(state.armies[0], 'slot_1'), unitById('custom_1').name]);
    const was = await shown();
    await page.evaluate(`(${change})(); saveState(); renderArmyDetail();`);
    assert.notDeepEqual(await shown(), was);
    await page.click('#nav-undo-btn');
    assert.deepEqual(await shown(), was);
  });
}
test('undo goes back 30 changes, the latest ones', async () => {
  await openSplit();
  await page.evaluate(() => { for (let i = 1; i <= 35; i++) { state.armies[0].name = 'Change ' + i; saveState(); } });
  const names = [];
  while (await page.isVisible('#nav-undo-btn')) { await page.click('#nav-undo-btn'); names.push(await page.evaluate(() => state.armies[0].name)); }
  assert.deepEqual([names.length, names[0], names.at(-1)], [30, 'Change 34', 'Change 5']);
});
test('moving a whole stack to a group that has some of it keeps the points', async () => {
  await openSplit();
  await inGroup('g2', 'openBGTFModal');
  await page.locator('#bg-tf-list [role=button]').click();
  await page.click('#bg-tf-confirm-btn');
  const all = await deployed();
  await page.evaluate(() => selectBGTab('army_1', 'g1'));
  await page.locator('[onclick^="removeFromBG"]').filter({ visible: true }).first().click();
  assert.ok(await deployed() < all);
  await inGroup('g2', 'openArmyBGUnitModal');
  await page.locator('#bg-unit-list [role=button]').click();
  await page.click('#bg-unit-confirm-btn');
  assert.deepEqual(await groups(), [[['slot_2', 1]], [['slot_1', 5]], []]);
  assert.equal(await deployed(), all);
  await inGroup('g3', 'openArmyBGUnitModal');   // now it is true
  assert.match(await page.textContent('#bg-unit-list'), /every unit is already placed/i);
  assert.equal(await page.isDisabled('#bg-unit-confirm-btn'), true);
});

// Free pick: 3 mechanized infantry and 2 on foot in One, 1 mechanized in Two. A fourth group is stored but not in use.
async function openFreePick() {
  const d = data(), e = (id, qty, transport) => ({ id, unitId: 'std_reg_inf', unitType: 'unit', qty, ...(transport && { transport }) });
  d.armies = [{ ...d.armies[1], id: 'army_1', bgCount: 3, battleGroups: [{ id: 'g1', name: 'One', symbol: 'skull', entries: [e('e1', 3, 'std_apc'), e('e2', 2)] }, { id: 'g2', name: 'Two', symbol: 'star', entries: [e('e3', 1, 'std_apc')] },
    { id: 'g3', name: 'Three <b>', symbol: 'flag', entries: [] }, { id: 'g4', name: 'Four', symbol: 'flag', entries: [] }] }];
  d.expeditionaryForces = [];
  await open(1200, 900, d);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
}
const stacks = () => page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).armies[0].battleGroups.map(g => g.entries.map(e => [e.id, e.qty, e.transport || null])));
const move = async (nth, to) => {
  await page.getByRole('button', { name: 'Move', exact: true }).nth(nth).click();
  await page.locator('#move-list [role=button]', { hasText: to }).click();
};
test('moving a free-pick unit keeps its quantity, transport and points, in one undo step', async () => {
  await openFreePick();
  const before = await deployed(), was = await stacks();
  await move(0, 'Three');
  assert.deepEqual(await stacks(), [[['e2', 2, null]], [['e3', 1, 'std_apc']], [['e1', 3, 'std_apc']], []]);
  assert.equal(await deployed(), before);
  assert.equal(await page.isVisible('#modal-move-entry'), false);
  assert.match(await page.textContent('#undo-toast'), /moved .* to Three <b>/i);
  await page.reload();
  assert.equal(await deployed(), before);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
  await move(0, 'Two');
  await page.click('#nav-undo-btn');
  assert.deepEqual((await stacks())[0], [['e2', 2, null]]);
  await openFreePick();
  await move(0, 'Three'); await page.click('#nav-undo-btn');
  assert.deepEqual(await stacks(), was);
});
test('a moved unit joins the same unit with the same transport, and no other', async () => {
  await openFreePick();
  const before = await deployed();
  await page.getByRole('button', { name: 'Move', exact: true }).nth(0).click();
  assert.match(await page.textContent('#move-title'), /×3$/);
  assert.deepEqual(await page.locator('#move-list [role=button]').evaluateAll(l => l.map(e => e.innerText.replace(/\s+/g, ' '))).then(l => l.map(t => [/^Two|^Three <b>/.exec(t)?.[0], /joins the ×1/.test(t)])), [['Two', true], ['Three <b>', false]]);
  await page.locator('#move-list [role=button]', { hasText: 'Two' }).click();
  assert.deepEqual((await stacks()).slice(0, 2), [[['e2', 2, null]], [['e3', 4, 'std_apc']]]);
  await move(0, 'Two');   // on foot
  assert.deepEqual((await stacks()).slice(0, 2), [[], [['e3', 4, 'std_apc'], ['e2', 2, null]]]);
  assert.equal(await deployed(), before);
});
test('moving part of a task force stack joins the rest of it', async () => {
  await openSplit();
  const before = await deployed();
  await move(0, 'Two');
  assert.deepEqual(await groups(), [[['slot_2', 1]], [['slot_1', 3]], []]);
  assert.equal(await deployed(), before);
});
test('a unit can be moved with the keyboard alone, and cancelling changes nothing', async () => {
  await openFreePick();
  const was = await stacks(), steps = await page.evaluate(() => _undoStack.length);
  await page.getByRole('button', { name: 'Move', exact: true }).nth(0).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.deepEqual([await stacks(), await page.evaluate(() => _undoStack.length)], [was, steps]);
  await page.waitForFunction(() => /openMoveEntry/.test(document.activeElement.getAttribute('onclick')));
  await page.keyboard.press('Enter');
  for (let i = 0; i < 6 && !await page.evaluate(() => document.activeElement.closest('#move-list')); i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.deepEqual((await stacks())[1], [['e3', 4, 'std_apc']]);
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('[data-group="g1"]')), true);   // stays where the user was
});
test('a hero does not join a unit of the same kind', async () => {
  await openFreePick();
  await page.evaluate(() => { state.armies[0].battleGroups[1].entries.push({ id: 'e4', unitId: 'std_reg_inf', unitType: 'hero', qty: 1 }); saveState(); renderArmyDetail(); });
  const before = await deployed();
  await move(1, 'Two');   // on foot, like the hero
  assert.deepEqual((await stacks())[1], [['e3', 1, 'std_apc'], ['e4', 1, null], ['e2', 2, null]]);
  assert.equal(await deployed(), before);
});
test('a unit another tab removed is not replaced by its neighbour, and Move says so', async () => {
  await openFreePick();
  await page.getByRole('button', { name: 'Move', exact: true }).nth(0).click();
  await page.evaluate(() => { state.armies[0].battleGroups[0].entries.shift(); });
  await page.locator('#move-list [role=button]', { hasText: 'Three' }).click();
  assert.deepEqual(await page.evaluate(() => state.armies[0].battleGroups.map(g => g.entries.map(e => e.id))), [['e2'], ['e3'], [], []]);
  assert.match(await page.textContent('#undo-toast'), /not moved/i);
});
test('the second click of a double click never lands on what was under a dialog', async () => {
  await openFreePick();
  for (const [open_, row] of [
    [() => page.getByRole('button', { name: 'Move', exact: true }).nth(0).click(), () => page.locator('#move-list [role=button]').first()],
    [() => page.evaluate(() => openBGNotesModal('army_1', 'g1')), () => page.locator('#modal-bg-notes .btn-primary, #modal-bg-notes .modal-close').first()],
  ]) {
    await open_();
    const box = await row().boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2];
    await page.evaluate(([x, y]) => {
      window.hits = 0;
      const b = document.createElement('button');
      b.id = 'under'; b.onclick = () => { hits++; };
      b.style.cssText = `position:fixed;left:${x - 20}px;top:${y - 10}px;width:40px;height:20px;z-index:1`;
      document.querySelector('.page.active').append(b);
    }, at);
    await page.mouse.dblclick(...at);
    assert.equal(await page.locator('.modal-bg.open').count(), 0);
    assert.equal(await page.evaluate(() => hits), 0);
    await page.waitForTimeout(600);
    await page.mouse.click(...at);
    assert.equal(await page.evaluate(() => { document.getElementById('under').remove(); return hits; }), 1);
  }
});
test('there is no Move without another group, and none to a group another tab removed', async () => {
  await openFreePick();
  await page.getByRole('button', { name: 'Move', exact: true }).nth(0).click();
  const was = (await stacks())[0];
  await page.evaluate(() => { state.armies[0].battleGroups = state.armies[0].battleGroups.filter(g => g.id !== 'g2'); });
  await page.locator('#move-list [role=button]', { hasText: 'Two' }).click();
  assert.deepEqual(await page.evaluate(() => state.armies[0].battleGroups[0].entries.map(e => e.id)), was.map(e => e[0]));
  const d = data(); d.armies = [{ ...d.armies[1], bgCount: 1 }]; d.expeditionaryForces = [];
  await open(320, 700, d);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  assert.equal(await page.getByRole('button', { name: 'Remove' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Move', exact: true }).count(), 0);
});

// ----------------------------------------------------------------- keyboard
test('every page can be reached and opened with Tab and Enter', async () => {
  for (const name of ['library', 'factions', 'taskforces', 'armies', 'forces', 'data', 'builder']) {
    await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
    for (let i = 0; i < 12 && await focused() !== 'tab-' + name; i++) await page.keyboard.press('Tab');
    assert.equal(await focused(), 'tab-' + name);
    await page.keyboard.press('Enter');
    assert.ok(await page.isVisible('#page-' + name));
    assert.equal(await page.getAttribute('#tab-' + name, 'aria-current'), 'page');
  }
});
test('nothing clickable is out of reach of the keyboard, on any page or dialog', async () => {
  await open(1200, 900, data());
  const missed = await page.evaluate(() => {
    const seen = new Set();
    const scan = where => document.querySelectorAll('[onclick]').forEach(e => {
      const code = e.getAttribute('onclick');
      if (!code || code === 'event.stopPropagation()' || !e.offsetParent && !e.closest('.open')) return;
      if (e.tabIndex < 0 && !e.querySelector('button,input,[tabindex="0"]')) seen.add(where + ': ' + e.tagName + ' ' + code.slice(0, 60));
    });
    ['builder', 'library', 'factions', 'taskforces', 'armies', 'forces', 'data'].forEach(p => { showPage(p); scan(p); });
    showFactionDetail('fac_1'); scan('faction');
    const dialog = (name, fn) => { fn(); scan(name); document.querySelectorAll('.modal-bg.open').forEach(m => closeModal(m.id)); };
    showPage('taskforces'); selectTF('tf_1'); scan('task force');
    dialog('add unit', () => openAddUnitModal('tf_1', 'core'));
    dialog('asset', () => openAssetPickerModal('tf_1'));
    showPage('armies'); selectArmy('army_1'); scan('army');
    dialog('add tf', () => openAddTFModal('army_1'));
    dialog('bg units', () => openArmyBGUnitModal('army_1', 'bg_1'));
    dialog('bg tf', () => openBGTFModal('army_1', 'bg_1'));
    dialog('compare', () => openCompareArmiesModal('army_1'));
    selectArmy('army_2'); scan('free army');
    dialog('free pick', () => openFPBGUnitModal('army_2', 'bg_2'));
    dialog('move', () => openMoveEntry('army_2', 'bg_2', 'fpe_1'));
    showPage('forces'); selectForce('ef_1'); scan('force');
    dialog('add army', () => openAddArmyEFModal('ef_1', 'ag_1'));
    return [...seen];
  });
  assert.deepEqual(missed, []);
});
test('Enter and Space work on filters, rows, and the names of cards that hold buttons', async () => {
  await open(1200, 900, data());
  await page.click('#tab-library');
  await page.focus('#lib-filters [data-filter="afv"]');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => libFilterClass), 'afv');
  await page.click('#tab-factions');
  await page.focus('.fac-builtin-row');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => currentFactionId), 'standard');
  await page.click('#tab-factions');
  await page.focus('.fac-card-name');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => currentFactionId), 'fac_1');
  await page.click('#tab-data');
  await page.setViewportSize({ width: 1200, height: 260 });   // short enough for Space to scroll
  await page.focus('.exp-cat-name');
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.querySelector('.exp-cat').classList.contains('open')));
  assert.equal(await page.evaluate(() => scrollY), top);
});
test('choosing a row by keyboard keeps focus on that row after the redraw', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('taskforces'); selectTF('tf_1'); openAssetPickerModal('tf_1'); });
  const row = page.locator('#modal-asset-picker .list-row').nth(2), code = await row.getAttribute('onclick');
  await row.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(c => document.activeElement.getAttribute('onclick') === c, code);
});
test('holding Enter never confirms a delete, or runs through a list of them', async () => {
  await page.evaluate(() => { for (let i = 0; i < 4; i++) addWeaponRow(); });
  await page.focus('[onclick*="removeWeapon(0)"]');
  for (let i = 0; i < 12; i++) await page.keyboard.down('Enter');   // repeats until released
  await page.keyboard.up('Enter');
  assert.equal(await page.evaluate(() => builderWeapons.length), 5);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => builderWeapons.length), 4);
});
test('when the used control is gone, focus moves to the page, not to nowhere', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => showPage('taskforces'));
  await page.focus('#page-taskforces [onclick^="selectTF"]:is(button)');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement.id === 'page-taskforces');
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('#page-taskforces')));
});
test('saving a unit by keyboard leaves focus on the save button', async () => {
  for (const name of ['One', 'Two']) {
    await page.fill('#b-name', name);
    await page.focus('#b-save-btn');
    await page.keyboard.press('Enter');
    if (name === 'Two') { await page.focus('#b-edit-hint button'); await page.keyboard.press('Enter'); }
    await page.waitForTimeout(100);
    assert.equal(await focused(), 'b-save-btn');
  }
});
test('tabbing backwards never hides the focused control behind the nav', async () => {
  await page.click('#tab-library');
  await page.evaluate(() => { scrollTo(0, document.body.scrollHeight); [...document.querySelectorAll('#page-library button')].at(-1).focus(); });
  for (let i = 0; i < 28; i++) {
    await page.keyboard.press('Shift+Tab');
    const [bottom, nav] = await page.evaluate(() => [document.activeElement.getBoundingClientRect().bottom, document.querySelector('nav').getBoundingClientRect().bottom]);
    assert.ok(bottom > nav, `press ${i}: hidden (${bottom} under ${nav})`);
  }
});
test('the quick-add popover takes focus and gives it back', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); currentArmyId = 'army_2'; showPage('library'); currentArmyId = 'army_2'; renderLibrary(); });
  const opener = page.locator('[onclick^="openLibQuickAddPopover"]').first(), code = await opener.getAttribute('onclick');
  await opener.focus();
  await page.keyboard.press('Enter');
  assert.match(await focused(), /libQuickAddUnit/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(c => document.activeElement.getAttribute('onclick') === c, code);
});
test('pressing a quantity button by keyboard keeps focus on it', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  const plus = page.locator('#page-armies [onclick^="changeFPEntryQty"]').last();
  const id = await plus.getAttribute('onclick');
  await plus.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.activeElement.getAttribute('onclick') === id, id);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => state.armies[1].battleGroups[0].entries[0].qty), 4);
});

// ------------------------------------------------------------------ dialogs
test('a dialog takes focus, keeps it, closes on Escape and gives it back', async () => {
  await open(1200, 900, data());
  await page.click('#tab-armies');
  const opener = page.locator('#page-armies [onclick="openNewArmyModal()"]').first();
  await opener.focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await openDialogs(), ['modal-army']);
  assert.equal(await page.getAttribute('#modal-army .modal', 'role'), 'dialog');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('#modal-army')), 'focus is not in the dialog');
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#modal-army')), 'focus left the dialog');
  }
  await page.keyboard.press('Escape');
  assert.deepEqual(await openDialogs(), []);
  await page.waitForFunction(() => document.activeElement.getAttribute('onclick') === 'openNewArmyModal()');
});
test('a dialog opened with the mouse takes focus as well', async () => {
  await page.click('#tab-armies');
  await page.click('#page-armies [onclick="openNewArmyModal()"]');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('#modal-army')));
});
test('Escape closes only the top dialog of a stack, and returns to the button that opened it', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('taskforces'); selectTF('tf_1'); openAssetPickerModal('tf_1'); });
  await page.focus('#modal-asset-picker [onclick*="openCustomAssetsModal"]');
  await page.keyboard.press('Enter');
  assert.deepEqual(await openDialogs(), ['modal-asset-picker', 'modal-custom-assets']);
  await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.up('Escape');   // held a little long
  assert.deepEqual(await openDialogs(), ['modal-asset-picker']);
  await page.waitForFunction(() => /openCustomAssetsModal/.test(document.activeElement.getAttribute('onclick')));
  await page.keyboard.press('Escape');
  assert.deepEqual(await openDialogs(), []);
});
test('Ctrl+Z does nothing to the page behind an open dialog', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); state.armies[0].name = 'Renamed'; saveState(); openNewArmyModal(); document.activeElement.blur(); });
  await page.keyboard.press('Control+z');
  assert.equal(await page.evaluate(() => state.armies[0].name), 'Renamed');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  assert.equal(await page.evaluate(() => state.armies[0].name), 'Host');
});
test('clicking outside a dialog closes it and gives the page back', async () => {
  await open(1200, 900, data());
  for (const dismiss of [() => page.mouse.click(5, 450), () => page.keyboard.press('Escape')]) {
    await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); openFPBGUnitModal('army_2', 'bg_2'); });
    const before = await page.locator('#page-armies .unit-card').count();
    await page.evaluate(n => { addFPUnit(n, 'unit'); }, before === 1 ? 'std_rabble' : 'std_infiltr');
    await dismiss();
    assert.deepEqual(await openDialogs(), []);
    assert.equal(await page.locator('#page-armies .unit-card').count(), before + 1);   // the page behind is redrawn
  }
  await page.click('#tab-data');
  assert.ok(await page.isVisible('#page-data'));
});

// ------------------------------------------------------------------ storage
test('with real storage full, a phone shows the notice and the backup still holds everything', async () => {
  await open(390, 844);
  await page.evaluate(() => {
    let chunk = 'x'.repeat(1 << 20), i = 0;
    while (chunk.length) { try { localStorage.setItem('fill' + i++, chunk); } catch (e) { chunk = chunk.slice(chunk.length / 2 + 1); } }
  });
  await page.fill('#b-name', 'Late Unit');
  await page.click('#b-save-btn');
  assert.equal(await page.textContent('#b-save-btn'), 'Not saved');
  const box = await page.locator('#unsaved-banner').boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 844, 'the notice is off screen');
  await page.click('#unsaved-banner button');
  assert.match(await page.inputValue('#export-json-text'), /Late Unit/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fill')).forEach(k => localStorage.removeItem(k)));
  await page.fill('#b-description', 'more');
  await page.click('#b-save-btn');
  assert.ok(!await page.isVisible('#unsaved-banner'));
  assert.match(await page.evaluate(() => localStorage.getItem('ls_army_builder')), /Late Unit/);
});

// ------------------------------------------------------------------ imports
test('importing a clashing army opens it, explains the clash, and undo takes it back', async () => {
  const d = data();
  d.customUnits[0].speed = 9;   // my Pact Rifles, unlike the ones in the file
  await open(390, 844, d);
  await page.evaluate(() => { showPage('armies'); openImportArmyModal(); });
  await page.fill('#import-army-text', JSON.stringify({ app: 'laserstorm-army-builder', kind: 'army', version: 1, data: {
    army: { id: 'army_9', name: 'From a friend', armyType: 'fp', bgCount: 3, battleGroups: [{ id: 'bg_9', name: 'One', symbol: 'flag', entries: [{ id: 'fpe_9', unitId: 'custom_f', unitType: 'unit', qty: 1 }] }] },
    customUnits: [unit('custom_f', 'Pact Rifles', { speed: 4 })] } }));
  await page.click('#import-army-btn:enabled');
  assert.deepEqual(await openDialogs(), ['modal-import-notes']);
  assert.match(await page.textContent('#import-notes-list'), /Pact Rifles.*Pact Rifles \(imported\)/);
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('#modal-import-notes')));
  await page.click('#modal-import-notes .btn-primary');
  assert.match(await page.textContent('#page-armies .unit-card'), /Pact Rifles \(imported\)/);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+z');
  assert.deepEqual(await page.evaluate(() => [state.armies.length, state.customUnits.length]), [2, 2]);
});
