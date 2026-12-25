// Number fields in Firefox. It always draws arrows inside them, and in the unit
// builder those covered the digits: Save 10 looked like Save 1.
//
//   PLAYWRIGHT=<path to playwright> FIREFOX=<path to firefox> node --test tools/firefox_fields.js
//
// Run by hand: CI installs only Chrome. Named *.test.js, it would have to run there.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const engine = require(process.env.PLAYWRIGHT || 'playwright')[process.env.ENGINE || 'firefox'];
const APP = 'file://' + (process.env.APP_HTML || path.join(__dirname, '..', 'index.html'));

let browser;
before(async () => { browser = await engine.launch(process.env.FIREFOX ? { executablePath: process.env.FIREFOX } : {}); });
after(() => browser.close());

for (const width of [320, 390, 768, 1024, 1200, 1440]) {
  test(`two digits fit in every number field of the builder at ${width}px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(APP);
    await page.selectOption('#b-class', 'ac');   // aircraft start at Save 10
    const hidden = await page.evaluate(() => [...document.querySelectorAll('#page-builder input[type=number]')].map(e => {
      const s = getComputedStyle(e), c = document.createElement('canvas').getContext('2d');
      c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      // clientWidth leaves out the arrows
      return [e.getAttribute('aria-label') || e.labels[0]?.textContent, Math.ceil(c.measureText('10').width), Math.floor(e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight))];
    }).filter(([, need, has]) => has < need).map(([name, need, has]) => `${name}: needs ${need}px, has ${has}px`));
    assert.deepEqual(hidden, []);
    await page.close();
  });
}
test('the arrow keys still change the value', async () => {
  const page = await browser.newPage();
  await page.goto(APP);
  await page.focus('#b-savenumber');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.inputValue('#b-savenumber'), '5');
  assert.equal(await page.evaluate(() => gatherBuilderUnit().saveNumber), 5);
  await page.close();
});

// Firefox also accepts letters, commas and spaces, then reports the field as
// empty. The app read that as "no target" or "default size" and saved it.
const TARGET = '[onchange^=setArmyPtsLimit]';
async function openArmy() {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto(APP);
  await page.evaluate(() => localStorage.setItem('ls_army_builder', JSON.stringify({ armies: [
    { id: 'army_1', name: 'Host', faction: null, bgCount: 1, armyType: 'tf', taskForceIds: [], battleGroups: [], pointsLimit: 2000 }] })));
  await page.reload();
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
  return page;
}
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).armies[0].pointsLimit);
for (const typed of ['1,500', '1500 ', '1 500', '1500pts']) {
  test(`typing "${typed}" as an army's target saves 1500`, async () => {
    const page = await openArmy();
    await page.focus(TARGET);
    await page.keyboard.press('Control+a');
    await page.keyboard.type(typed);
    await page.keyboard.press('Tab');
    assert.equal(await saved(page), 1500);
    await page.close();
  });
}
for (const [typed, target] of [['1e3', 1], ['-500', null], ['10-20', 2000]]) {   // as Chrome reads them
  test(`typing "${typed}" as an army's target never becomes another number`, async () => {
    const page = await openArmy();
    await page.focus(TARGET);
    await page.keyboard.press('Control+a');
    await page.keyboard.type(typed);
    await page.keyboard.press('Tab');
    assert.equal(await saved(page), target);
    await page.close();
  });
}
test('a target the browser cannot read leaves the saved one alone', async () => {
  const page = await openArmy();
  await page.focus(TARGET);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('1.5.0');
  await page.keyboard.press('Tab');
  assert.equal(await saved(page), 2000);
  assert.equal(await page.inputValue(TARGET), '2000');
  await page.close();
});
test('a limit Edit Army cannot read is refused, and the saved one stays', async () => {
  const page = await openArmy();
  await page.evaluate(() => openEditArmyModal('army_1'));
  await page.focus('#army-points-limit');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('1.500.000');
  await page.click('#army-modal-save-btn');
  assert.equal(await saved(page), 2000);
  assert.equal(await page.textContent('#army-points-limit-err.visible'), 'Enter a whole number, or leave it empty.');
  await page.close();
});
test('clearing the target still removes it', async () => {
  const page = await openArmy();
  await page.focus(TARGET);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Tab');
  assert.equal(await saved(page), null);
  await page.close();
});
test('a letter in Size does not bring back the default size', async () => {
  const page = await browser.newPage();
  await page.goto(APP);
  await page.focus('#b-unit-size');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('1a2');
  assert.equal(await page.evaluate(() => gatherBuilderUnit().customSize), 12);
  await page.close();
});
test('a custom trait can still cost less than zero, in halves', async () => {
  const page = await browser.newPage();
  await page.goto(APP);
  await page.evaluate(() => openModal('modal-custom-trait'));
  await page.focus('#ct-cost');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('-0.5');
  assert.equal(await page.inputValue('#ct-cost'), '-0.5');
  await page.close();
});
test('pasting "1,500 pts" keeps the number', async () => {
  const page = await openArmy();
  await page.evaluate(() => { const t = document.createElement('textarea'); t.id = 'clip'; t.value = '1,500 pts'; document.body.append(t); });
  await page.focus('#clip');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.focus(TARGET);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Tab');
  assert.equal(await saved(page), 1500);
  await page.close();
});
test('a trait cost with a comma is refused, not saved as 0', async () => {
  const page = await browser.newPage();
  await page.goto(APP);
  await page.evaluate(() => {
    state.customTraits.push({ id: 'ct_1', name: 'Zeal', cost: 2, description: '', faction: '', type: 'stand', reqs: [] });
    openModal('modal-custom-trait');
    editCustomTrait('ct_1');
  });
  const cost = () => page.evaluate(() => state.customTraits[0].cost);
  await page.focus('#ct-cost');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('0,5');
  await page.evaluate(() => saveCustomTrait());
  assert.equal(await cost(), 2);
  assert.equal(await page.textContent('#ct-cost-err.visible'), 'Enter a number with a dot, like 0.5.');
  await page.evaluate(() => editCustomTrait('ct_1'));   // starting again clears the message
  assert.equal(await page.locator('#ct-cost-err.visible').count(), 0);
  await page.focus('#ct-cost');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('0.5');
  await page.evaluate(() => saveCustomTrait());
  assert.equal(await cost(), 0.5);
  await page.evaluate(() => editCustomTrait('ct_1'));
  await page.focus('#ct-cost');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('1.');   // stopped after the dot
  await page.evaluate(() => saveCustomTrait());
  assert.equal(await cost(), 1);
  await page.close();
});
