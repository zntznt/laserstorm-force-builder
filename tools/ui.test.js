// Browser checks: trait picking, phone cards, keyboard use and dialogs.
//
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to browser> node --test tools/ui.test.js
//
// Both variables are optional when Playwright is installed normally.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const APP = 'file://' + (process.env.APP_HTML || path.join(__dirname, '..', 'index.html'));

let browser, page, errors;
before(async () => { browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}); });
after(() => browser.close());
beforeEach(async () => { await open(1200, 900); });
afterEach(async () => { await page.context().close(); assert.deepEqual(errors, []); });

async function open(width, height, data) {
  if (page && !page.isClosed()) await page.context().close();
  page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.setDefaultTimeout(5000);
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  if (data) {
    await page.evaluate(d => localStorage.setItem('ls_army_builder', JSON.stringify(d)), data);
    await page.reload();
  }
}
const unit = (id, name, o = {}) => ({ id, name, class: 'inf', faction: '', speed: 4, mobility: 'troop', aim: 5, assault: 0, saveNumber: 5, morale: 4, standTraits: [], weapons: [], ...o });
const data = () => ({
  customFactions: [{ id: 'fac_1', name: 'Pact', icon: 'flag', color: '#aa5500', description: 'x' }],
  customUnits: [unit('custom_1', 'Pact Rifles'), unit('custom_2', 'Pact Carrier', { class: 'afv', mobility: 'track', standTraits: [['Transport', 1.5, 'x', 2]] })],
  customTraits: [], customTFTypes: [], customTacticalAssets: [{ id: 'as1', name: 'Eye', faction: null, use: ['Activation'], fn: 'x' }],
  taskForces: [{ id: 'tf_1', name: 'First', tfType: 'infantry', commander: 'C', faction: 'any', units: [{ id: 'slot_1', unitId: 'std_reg_inf', role: 'core', unitType: 'unit', quantity: 2 }] }],
  armies: [
    { id: 'army_1', name: 'Host', faction: null, bgCount: 3, armyType: 'tf', taskForceIds: ['tf_1'], battleGroups: [{ id: 'bg_1', name: 'One', symbol: 'flag', entries: [] }] },
    { id: 'army_2', name: 'Free', faction: null, bgCount: 3, armyType: 'fp', taskForceIds: [],
      battleGroups: [{ id: 'bg_2', name: 'One', symbol: 'flag', entries: [{ id: 'fpe_1', unitId: 'std_reg_inf', unitType: 'unit', qty: 2, transport: 'std_apc' }] }] }],
  expeditionaryForces: [{ id: 'ef_1', name: 'Push', agCount: 3, symbol: null, armyGroups: [{ id: 'ag_1', name: 'AG', symbol: 'star', armyIds: ['army_1'] }] }],
  tfTemplates: [],
});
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
test('mechanized cards stay side by side on a wide screen', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  const [a, b] = await page.locator('#page-armies .mech-half').evaluateAll(l => l.map(e => e.getBoundingClientRect().top));
  assert.equal(a, b);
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
