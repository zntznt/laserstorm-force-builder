// What a newcomer relies on: unfinished work isn't lost quietly, deletes say what
// they affect, and saving, importing and backing up say what really happened.
//
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to browser> node --test tools/first_use.test.js
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { open: openPage, unit, data } = require('./test_page.js');

let page;
const open = async (...args) => (page = await openPage(...args));
beforeEach(() => { page = require('./test_page.js').page; });
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')));
const file = (kind, d, extra = {}) => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'laserstorm-army-builder', kind, version: 1, data: d, ...extra })) });

// A half-built unit with something in every part of the form.
async function draft() {
  await page.fill('#b-name', 'Half Done');
  await page.evaluate(() => { currentBuilderTraits = [['Stubborn', 1]]; addWeaponRow(); builderWeapons[1].name = 'Big Gun'; renderWeaponRows(); calculateBuilder(); });
  await page.fill('#b-speed', '7');
}
const form = () => page.evaluate(() => { const u = gatherBuilderUnit(); return [u.name, u.class, u.speed, u.standTraits.length, u.weapons.length, u.weapons[1]?.name]; });
const DRAFT = ['Half Done', 'inf', 7, 1, 2, 'Big Gun'];

test('changing the class can be taken back with everything it cleared', async () => {
  await draft();
  await page.selectOption('#b-class', 'ac');
  assert.equal((await form())[4], 1);
  await page.click('#builder-kept button');
  assert.deepEqual(await form(), DRAFT);
  assert.ok(!await page.isVisible('#builder-kept'));
});
test('a class change that clears nothing says nothing', async () => {
  await page.fill('#b-name', 'Just a name');
  await page.selectOption('#b-class', 'ac');
  await page.selectOption('#b-class', 'inf');
  assert.ok(!await page.isVisible('#builder-kept'));
});
test('New Unit, Edit, Clone and Reset keep a half-built unit within reach', async () => {
  for (const replace of [
    async () => { await page.click('#tab-library'); await page.click('#page-library [onclick*="resetBuilder()"]'); },
    async () => { await page.click('#tab-library'); await page.locator('[onclick="editUnit(\'custom_1\')"]').first().click(); },
    async () => { await page.click('#tab-library'); await page.locator('[onclick="cloneUnit(\'custom_1\')"]').first().click(); },
    async () => { const b = page.locator('#page-builder [onclick*="confirmBtn(this,resetBuilder)"]'); await b.click(); await b.click(); },
  ]) {
    await open(1200, 900, data());
    await draft();
    await replace();
    assert.notDeepEqual(await form(), DRAFT);
    await page.click('#builder-kept button');
    assert.deepEqual(await form(), DRAFT);
    await page.click('#b-save-btn');
    assert.ok((await saved()).customUnits.some(u => u.name === 'Half Done'));
    assert.equal((await saved()).customUnits.find(u => u.id === 'custom_1').name, 'Pact Rifles');
  }
});
test('bringing back an unfinished edit still updates the unit it belongs to', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '9');
  await page.click('#tab-library');
  await page.click('#page-library [onclick*="resetBuilder()"]');
  await page.click('#builder-kept button');
  await page.click('#b-save-btn');
  const units = (await saved()).customUnits;
  assert.deepEqual([units.length, units[0].speed], [2, 9]);
});
test('leaving warns about a half-built unit, and only then', async () => {
  const warned = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  assert.equal(await warned(), false);
  await draft();
  assert.equal(await warned(), true);
  await page.click('#b-save-btn');
  assert.equal(await warned(), false);
  await page.evaluate(() => editUnit(state.customUnits[0].id));
  assert.equal(await warned(), false);
});

test('deleting something in use says where it is used, before and after', async () => {
  const d = data();
  d.taskForces[0].units.push({ id: 'slot_2', unitId: 'custom_1', role: 'core', unitType: 'unit', quantity: 1 });
  await open(1200, 900, d);
  await page.click('#tab-library');
  const del = page.locator('[onclick*="deleteCustomUnit(\'custom_1\')"]').first();
  await del.click();
  assert.match(await del.textContent(), /used in 1 task force/i);
  await del.click();
  assert.match(await page.textContent('#undo-toast'), /Pact Rifles.*1 task force.*undo/is);
  await page.click('#tab-taskforces');
  await page.evaluate(() => selectTF('tf_1'));
  const tf = page.locator('[onclick*="deleteTF(\'tf_1\')"]').first();
  await tf.click();
  assert.match(await tf.textContent(), /used in 1 army/i);
  await tf.click();
  assert.match(await page.textContent('#undo-toast'), /First.*1 army.*undo/is);
  await page.click('#nav-undo-btn'); await page.click('#nav-undo-btn');
  assert.deepEqual((await saved()).taskForces, d.taskForces);
});

for (const [kind, tab, opener, input, key, list] of [
  ['army', 'armies', 'openImportArmyModal()', 'import-army', 'army', 'armies'],
  ['taskforce', 'taskforces', 'openImportTFModal()', 'import-tf', 'taskForce', 'taskForces'],
  ['force', 'forces', 'openImportForceModal()', 'import-force', 'force', 'expeditionaryForces'],
]) {
  test(`a downloaded ${kind} file can be opened where it belongs, and a second copy is announced first`, async () => {
    const d = data(), thing = { ...d[list][0], id: 'other' };
    await open(390, 844, d);
    await page.click('#tab-' + tab);
    await page.evaluate(opener);
    await page.setInputFiles(`#${input}-file`, file(kind, { [key]: thing }));
    await page.waitForSelector(`#${input}-btn:enabled`);
    assert.match(await page.textContent(`#${input}-preview`), new RegExp(`already have.*${thing.name}`, 'i'));
    await page.click(`#${input}-btn`);
    assert.equal((await saved())[list].length, d[list].length + 1);
    assert.match(await page.textContent('#undo-toast'), new RegExp(`imported.*${thing.name}`, 'i'));
  });
}
test('a file in the wrong place is sent to the right page', async () => {
  const where = { army: 'Armies', taskforce: 'Task Forces', force: 'Expeditionary Forces', faction: 'Data', full: 'Data' };
  for (const [tab, opener, input, own] of [['armies', 'openImportArmyModal()', 'import-army', 'army'], ['taskforces', 'openImportTFModal()', 'import-tf', 'taskforce'], ['forces', 'openImportForceModal()', 'import-force', 'force']]) {
    await page.click('#tab-' + tab);
    await page.evaluate(opener);
    for (const [kind, name] of Object.entries(where)) {
      if (kind === own) continue;
      await page.fill(`#${input}-text`, JSON.stringify({ app: 'laserstorm-army-builder', kind, data: {} }));
      await page.waitForFunction(([id, n]) => new RegExp(`the ${n} page`).test(document.getElementById(id).textContent), [`${input}-msg`, name]);
    }
    await page.keyboard.press('Escape');
  }
});

test('the Data page says when the last backup was made and what has changed since', async () => {
  await open(1200, 900, data());
  await page.click('#tab-data');
  assert.match(await page.textContent('#data-backup-status'), /no backup/i);
  await page.click('#page-data [onclick="doExportFullBackup()"]');
  await Promise.all([page.waitForEvent('download'), page.click('#export-download-btn')]);
  await page.keyboard.press('Escape');
  assert.match(await page.textContent('#data-backup-status'), /last backup.*no changes since/is);
  await page.evaluate(() => { state.armies[0].name = 'x'; saveState(); showPage('data'); });
  assert.match(await page.textContent('#data-backup-status'), /1 change since/i);
});
test('restoring shows the age of the backup and what it replaces', async () => {
  await open(1200, 900, data());
  await page.click('#tab-data');
  await page.setInputFiles('#import-file', file('full', { armies: [] }, { exportedAt: '2026-01-02T10:00:00Z' }));
  await page.waitForSelector('#import-btn:enabled');
  const text = await page.textContent('#import-preview');
  assert.match(text, /2026/);
  assert.match(text, /you have now.*2 unit.*2 army/is);
  assert.match(text, /undo.*until you reload/is);
});
test('the print dialog warns when units are not in a battle group', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => openPrintModal('army', 'army_1'));
  assert.match(await page.textContent('#print-note'), /2 units.*not in a battle group/i);
  await page.evaluate(() => { closeModal('modal-print'); openPrintModal('army', 'army_2'); });
  assert.ok(!await page.isVisible('#print-note'));
});
test('Add Selected waits for a selection', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); openArmyBGUnitModal('army_1', 'bg_1'); });
  assert.ok(await page.isDisabled('#bg-unit-confirm-btn'));
  await page.locator('#bg-unit-list .list-row').first().click();
  assert.ok(await page.isEnabled('#bg-unit-confirm-btn'));
});
test('a page opens at its top, and its name is readable in the navigation when there is room', async () => {
  await open(390, 844, data());
  await page.click('#tab-library');   // drawn once, so it is long enough to open partway down
  await page.click('#tab-builder');
  await page.evaluate(() => scrollTo(0, 700));
  assert.ok(await page.evaluate(() => scrollY) > 300);
  await page.click('#tab-library');
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.ok((await page.locator('#page-builder #b-name').evaluate(e => { showPage('builder'); return e.getBoundingClientRect().width; })) > 200);
  await open(1440, 900, data());
  for (const id of ['taskforces', 'armies', 'data']) assert.ok(await page.locator(`#tab-${id} .nav-label`).evaluate(e => e.offsetWidth >= e.scrollWidth && e.offsetWidth > 20), id);
  assert.ok(await page.evaluate(() => document.querySelector('nav').offsetHeight) < 60);
});
test('editing a trait for both stands and weapons keeps it for both', async () => {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Zeal', cost: 1, description: 'x', type: 'both', reqs: [], stackable: false }];
  await open(1200, 900, d);
  await page.evaluate(() => { openCustomTraitModal(); editCustomTrait('t1'); });
  await page.fill('#ct-cost', '2');
  await page.click('#ct-save-btn');
  const t = (await saved()).customTraits[0];
  assert.deepEqual([t.type, t.cost], ['both', 2]);
});

// ------------------------------------------------- second review: keeping units
const back = () => page.click('#builder-kept button');
const name = () => page.inputValue('#b-name');
const newUnit = async () => { await page.click('#tab-library'); await page.click('#page-library [onclick*="resetBuilder()"]'); };

test('a one-stand unit comes back with one stand and the same price', async () => {
  const d = data();
  d.customUnits.push(unit('custom_3', 'Colossus', { class: 'sh', mobility: 'track', customSize: 1, saveNumber: 3, weapons: [{ name: 'Gun', mode: 'at', type: 'p', range: 5, shots: 2, impact: 3, traits: [] }] }));
  await open(1200, 900, d);
  const price = () => page.evaluate(() => calcPoints(state.customUnits.find(u => u.id === 'custom_3')).unitPts);
  const before = await price();
  await page.evaluate(() => editUnit('custom_3'));
  await page.selectOption('#b-class', 'inf');
  await back();
  await page.click('#b-save-btn');
  assert.equal(await price(), before);
  assert.equal((await saved()).customUnits[2].customSize, 1);
});
test('wandering through classes never loses the unit it started from', async () => {
  for (const tweak of [false, true]) {
    await open(1200, 900);
    await draft();
    for (const c of ['beh', 'sh', 'cav']) { await page.selectOption('#b-class', c); if (tweak) await page.fill('#b-aim', '3'); }
    await page.selectOption('#b-class', 'inf');
    for (let i = 0; i < 6 && await name() + (await form())[4] !== 'Half Done2'; i++) await back();
    assert.deepEqual(await form(), DRAFT);
  }
});
test('bringing one unit back keeps the one it replaces', async () => {
  await page.fill('#b-name', 'Alpha');
  await newUnit();
  await page.fill('#b-name', 'Bravo');
  for (const expected of ['Alpha', 'Bravo', 'Alpha']) { await back(); assert.equal(await name(), expected); }
});
test('an older draft can no longer overwrite a version saved since', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-speed', '9');
  await page.evaluate(() => editUnit('custom_2'));
  await page.evaluate(() => editUnit('custom_1'));
  await page.fill('#b-aim', '2');
  await page.click('#b-save-btn');
  await back();
  assert.equal(await page.inputValue('#b-speed'), '9');
  await page.click('#b-save-btn');
  const u = (await saved()).customUnits;
  assert.deepEqual([u.length, u[0].speed, u[0].aim], [2, 4, 2]);
});
test('saving what a class change left closes its notice', async () => {
  await draft();
  await page.selectOption('#b-class', 'ac');
  await page.click('#b-save-btn');
  assert.ok(!await page.isVisible('#builder-kept'));
});
test('an empty form is never treated as unfinished work', async () => {
  await open(1200, 900, data());
  const quiet = async () => { assert.equal(await page.evaluate(() => _builderDirty()), false); assert.ok(!await page.isVisible('#builder-kept')); };
  await page.evaluate(() => goCreateUnitForFaction('fac_1')); await quiet();
  await page.evaluate(() => goCreateUnitForFaction('fac_1')); await quiet();
  for (const c of ['beh', 'inf', 'sh', 'cav']) { await page.selectOption('#b-class', c); await quiet(); }
});
test('leaving also warns about a unit waiting to be brought back', async () => {
  await page.fill('#b-name', 'Alpha');
  await newUnit();
  assert.equal(await page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
});

// --------------------------------------------------- second review: honest status
const status = async () => { await page.click('#tab-builder'); await page.click('#tab-data'); return page.textContent('#data-backup-status'); };
test('restoring an old file shows its own date, and undoing that brings the old status back', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { _markBackedUp(); saveState(); saveState(); });
  const before = await status();
  assert.match(before, /2 changes since/);
  await page.setInputFiles('#import-file', file('full', { armies: [] }, { exportedAt: '2025-03-04T10:00:00Z' }));
  await page.click('#import-btn:enabled'); await page.click('#import-btn');
  assert.match(await status(), /2025.*no changes since/);
  await page.click('#nav-undo-btn');
  const after = await status();
  assert.equal(after.replace(/\d+ changes?/, ''), before.replace(/\d+ changes?/, ''));
  assert.match(after, /[23] changes since/);
});
test('an undo counts as a change since the last backup', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { state.armies[0].name = 'x'; saveState(); _markBackedUp(); });
  await page.click('#nav-undo-btn');
  assert.match(await status(), /1 change since/);
});
test('deleting says so for templates and expeditionary forces too', async () => {
  const d = data();
  d.tfTemplates = [{ id: 'tft_1', name: 'Block', tfType: 'infantry', units: [{ unitId: 'custom_1', role: 'core', unitType: 'unit', quantity: 2 }] }];
  await open(1200, 900, d);
  await page.click('#tab-library');
  const unitDel = page.locator('[onclick*="deleteCustomUnit(\'custom_1\')"]').first();
  await unitDel.click(); assert.match(await unitDel.textContent(), /1 template/);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
  const armyDel = page.locator('[onclick*="deleteArmy(\'army_1\')"]').first();
  await armyDel.click(); assert.match(await armyDel.textContent(), /1 expeditionary force/);
});
test('a unit used only as a transport counts as in use', async () => {
  const d = data();
  d.taskForces[0].units[0].transport = 'custom_2';
  d.armies[1].battleGroups[0].entries[0].transport = 'custom_2';
  await open(1200, 900, d);
  assert.equal(await page.evaluate(() => _unitUse('custom_2')), '1 task force, 2 armies');
});
test('an empty file is reported, and Import never acts on text that was replaced', async () => {
  await open(1200, 900, data());
  await page.evaluate(() => { showPage('armies'); openImportArmyModal(); });
  await page.setInputFiles('#import-army-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('') });
  await page.waitForFunction(() => /empty/i.test(document.getElementById('import-army-msg').textContent));
  await page.setInputFiles('#import-army-file', file('army', { army: { name: 'First one' } }));
  await page.waitForSelector('#import-army-btn:enabled');
  await page.evaluate(() => { const t = document.getElementById('import-army-text'); t.value = '{'; onImportArmyTextChange(); document.getElementById('import-army-btn').click(); doImportArmy(); });
  assert.equal((await saved()).armies.length, 2);
});
test('page names show in the navigation at common laptop widths, on one row, with Undo', async () => {
  for (const width of [1200, 1280, 1366, 1440]) {
    await open(width, 800, data());
    await page.evaluate(() => { saveState(); });
    await page.waitForTimeout(300);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.nav-label')].filter(e => e.offsetWidth < 15 || e.scrollWidth > e.offsetWidth + 1).map(e => e.textContent));
    assert.deepEqual(cut, [], `${width}px`);
    assert.ok(await page.evaluate(() => document.querySelector('nav').offsetHeight) < 60, `${width}px wraps`);
  }
});
