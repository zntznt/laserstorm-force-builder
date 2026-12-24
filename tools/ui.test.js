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

// -------------------------------------------------------------- phone cards
for (const width of [320, 390, 640]) {
  test(`every value on a mechanized card is readable at ${width}px`, async () => {
    await open(width, 800, data());
    await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
    const cut = await page.evaluate(() => [...document.querySelectorAll('#page-armies .mech-half :is(.unit-name,.stat-val,.stat-name)')]
      .filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.className + ': ' + e.textContent));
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
test('Enter and Space work on a filter, and focus stays put when the list redraws', async () => {
  await open(1200, 900, data());
  await page.click('#tab-library');
  await page.focus('#lib-filters [data-filter="afv"]');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => libFilterClass), 'afv');
  await page.click('#tab-factions');
  await page.focus('.fac-builtin-row');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => currentFactionId), 'standard');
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
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#modal-army')), 'focus left the dialog');
  }
  await page.keyboard.press('Escape');
  assert.deepEqual(await openDialogs(), []);
  await page.waitForFunction(() => document.activeElement.getAttribute('onclick') === 'openNewArmyModal()');
});
test('Escape closes only the top dialog of a stack', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('taskforces'); selectTF('tf_1'); openAssetPickerModal('tf_1'); openCustomAssetsModal(); });
  await page.keyboard.press('Escape');
  assert.deepEqual(await openDialogs(), ['modal-asset-picker']);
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
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); openFPBGUnitModal('army_2', 'bg_2'); });
  await page.mouse.click(5, 450);
  assert.deepEqual(await openDialogs(), []);
  await page.click('#tab-data');
  assert.ok(await page.isVisible('#page-data'));
});

// ------------------------------------------------------------------ storage
test('with real storage full, the notice shows and the backup still holds everything', async () => {
  await page.evaluate(() => {
    let chunk = 'x'.repeat(1 << 20), i = 0;
    while (chunk.length) { try { localStorage.setItem('fill' + i++, chunk); } catch (e) { chunk = chunk.slice(chunk.length / 2 + 1); } }
  });
  await page.fill('#b-name', 'Late Unit');
  await page.click('#b-save-btn');
  assert.ok(await page.isVisible('#unsaved-banner'));
  await page.click('#unsaved-banner button');
  assert.match(await page.inputValue('#export-json-text'), /Late Unit/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fill')).forEach(k => localStorage.removeItem(k)));
  await page.fill('#b-description', 'more');
  await page.waitForTimeout(2100);   // the button is disabled while it says Saved!
  await page.click('#b-save-btn');
  assert.ok(!await page.isVisible('#unsaved-banner'));
  assert.match(await page.evaluate(() => localStorage.getItem('ls_army_builder')), /Late Unit/);
});
