// One browser per test file, one fresh page per test, for checks that need a
// real browser. Every test fails if the app logs an uncaught error.
//
// PLAYWRIGHT=<path to playwright> CHROMIUM=<path to browser> are optional when
// Playwright is installed normally. APP_HTML points it at another build.
const { before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const APP = 'file://' + (process.env.APP_HTML || path.join(__dirname, '..', 'index.html'));

let browser, page, errors;
before(async () => { browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}); });
after(() => browser.close());
beforeEach(async () => { await open(1200, 900); });
afterEach(async () => { await page.context().close(); assert.deepEqual(errors, []); });

async function open(width, height, data, options = {}) {
  if (page && !page.isClosed()) await page.context().close();
  page = await (await browser.newContext({ viewport: { width, height }, ...options })).newPage();
  page.setDefaultTimeout(5000);
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  if (data) {
    await page.evaluate(d => localStorage.setItem('ls_army_builder', JSON.stringify(d)), data);
    await page.reload();
  }
  return page;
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
module.exports = { open, unit, data, get page() { return page; } };
