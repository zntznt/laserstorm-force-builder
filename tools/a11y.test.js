// Accessibility checks, measured in a real browser: names from its accessibility
// tree, contrast from computed colours, sizes from layout, announcements from
// live regions.
//
//   PLAYWRIGHT=<path to playwright> CHROMIUM=<path to browser> node --test tools/a11y.test.js
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { open: openPage, unit, data } = require('./test_page.js');

let page;
const open = async (...args) => (page = await openPage(...args));
beforeEach(() => { page = require('./test_page.js').page; });

function rich() {
  const d = data();
  d.customTraits = [{ id: 't1', name: 'Shield Wall', cost: 1, description: 'Stand firm', type: 'both', reqs: [{ type: 'faction', vals: ['fac_1'] }], stackable: true, stackCap: 3 }];
  d.customTFTypes = [{ id: 'ctft_1', name: 'Mob', slots: { inf: [1, 6] } }];
  d.customUnits[0] = unit('custom_1', 'Pact Rifles', { faction: 'fac_1', description: 'Line troops', standTraits: [['Shield Wall', 1, 'x', 2]],
    weapons: [{ name: 'Rifle', mode: 'ai', type: 'p', range: 2, shots: 1, impact: 0, traits: [['Frag', 0]] }] });
  d.taskForces[0].tacAsset = 'custom_as1';
  d.taskForces[0].units.push({ id: 'slot_2', unitId: 'custom_1', role: 'support', unitType: 'unit', quantity: 1, transport: 'std_apc' });
  d.armies[0].battleGroups[0].entries = [{ id: 'e_1', tfId: 'tf_1', slotId: 'slot_1', qty: 1 }];
  d.armies[1].battleGroups[0].entries.push({ id: 'fpe_2', unitId: 'custom_1', unitType: 'unit', qty: 1 });
  d.tfTemplates = [{ id: 'tft_1', name: 'Block', tfType: 'infantry', units: [{ unitId: 'std_reg_inf', role: 'core', unitType: 'unit', quantity: 2 }] }];
  return d;
}
// Every page, detail view and dialog, as code that opens it.
const VIEWS = {
  builder: `editUnit('custom_1'); toggleCostRef(); toggleBuilderBreakdown()`, library: `showPage('library')`, factions: `showPage('factions')`, faction: `showPage('factions'); showFactionDetail('fac_1')`,
  'task forces': `showPage('taskforces')`, 'task force': `showPage('taskforces'); selectTF('tf_1')`, armies: `showPage('armies')`, army: `showPage('armies'); selectArmy('army_1')`,
  'free-pick army': `showPage('armies'); selectArmy('army_2')`, forces: `showPage('forces')`, force: `showPage('forces'); selectForce('ef_1')`, data: `showPage('data'); toggleExportCatCollapse('customUnits')`,
  'renaming a group': `showPage('armies'); selectArmy('army_2'); startBGNameEdit('bg_2')`,
};
const DIALOGS = {
  export: `exportArmy('army_1')`, 'import army': `openImportArmyModal()`, 'import task force': `openImportTFModal()`, 'import force': `openImportForceModal()`, compare: `openCompareArmiesModal('army_1')`,
  'stand traits': `openTraitPicker('stand')`, 'weapon traits': `editUnit('custom_1'); openTraitPicker('weapon',0)`, 'save template': `openSaveTFTemplateModal('tf_1')`, templates: `openTFTemplatesModal()`, 'new task force': `openNewTFModal()`,
  'task force types': `openCustomTFTypeModal()`, 'add unit': `showPage('taskforces'); selectTF('tf_1'); openAddUnitModal('tf_1','core'); addUnitSelectedId='std_reg_inf'; renderAddUnitList()`, asset: `openAssetPickerModal('tf_1')`, assets: `openCustomAssetsModal()`,
  'new army': `openNewArmyModal()`, 'add task force': `openAddTFModal('army_1')`, 'add to group': `openArmyBGUnitModal('army_1','bg_1')`, 'add whole task force': `openBGTFModal('army_1','bg_1')`, 'move unit': `openMoveEntry('army_2','bg_2','fpe_1')`, 'free pick': `openFPBGUnitModal('army_2','bg_2')`,
  'new force': `openNewForceModal()`, 'add army': `openAddArmyEFModal('ef_1','ag_1')`, 'group description': `openEditAGDescModal('ef_1','ag_1')`, 'group notes': `openBGNotesModal('army_1','bg_1')`, print: `openPrintModal('army','army_1')`,
  transport: `showPage('taskforces'); selectTF('tf_1'); openTransportPickerTF('tf_1','slot_1')`, faction: `openFactionModal()`, trait: `openCustomTraitModal(); document.querySelectorAll('.req-pill').forEach(p=>p.click())`,
};
async function eachView(width, height, visit) {
  await open(width, height, rich());
  await page.addStyleTag({ content: '*{transition:none!important}' });
  for (const [name, code] of [...Object.entries(VIEWS), ...Object.entries(DIALOGS).map(([n, c]) => ['dialog: ' + n, c])]) {
    await page.evaluate(code);
    await page.waitForTimeout(20);
    await visit(name);
    await page.evaluate(() => { while (_dialogs.length) closeModal(_dialogs.at(-1).id); editingBGId = null; });
  }
}

test('every control has a name of its own, not just a placeholder', async () => {
  const bad = new Set();
  let cdp, of;
  await eachView(1200, 900, async view => {
    if (of !== page) { of = page; cdp = await page.context().newCDPSession(page); }
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    for (const n of nodes) {
      if (n.ignored || !['button', 'textbox', 'searchbox', 'combobox', 'spinbutton', 'checkbox', 'radio', 'link', 'dialog'].includes(n.role?.value)) continue;
      const name = (n.name?.value || '').replace(/[\ue000-\uf8ff\s]/g, '');
      const source = (n.name?.sources || []).find(s => s.value && !s.superseded);
      if (!name || /^[+\u2212\u00d7-]$/.test(name)) bad.add(`${view}: ${n.role.value} "${n.name?.value || ''}"`);
      else if (source?.nativeSource === 'placeholder' || source?.attribute === 'placeholder') bad.add(`${view}: ${n.role.value} named by placeholder "${n.name.value}"`);
    }
  });
  assert.deepEqual([...bad].slice(0, 25), [], `${bad.size} in total`);
});

test('all active text is readable (WCAG AA contrast)', async () => {
  const bad = new Map();
  await eachView(1200, 900, async view => {
    for (const [pair, sample] of await page.evaluate(() => {
      const parse = c => { const m = c.match(/[\d.]+/g).map(Number); return c.startsWith('color(srgb') ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; };
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
      const lum = c => c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const top = [...document.querySelectorAll('.modal-bg.open')].at(-1), out = [];
      const walker = document.createTreeWalker(top || document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent.trim(), el = walker.currentNode.parentElement;
        if (!text || /^[\s•·|&/-]+$/.test(text) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName)) continue;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height || el.closest('[disabled],[aria-disabled="true"],.sr-only,.skip-link,.unit-desc:not(.expanded),#undo-toast')) continue;
        const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e);
        let bg = [13, 17, 23], opacity = 1;
        for (const e of chain) {
          const s = getComputedStyle(e);
          opacity *= +s.opacity;
          bg = over(parse(s.backgroundColor), bg);
        }
        const s = getComputedStyle(el), color = parse(s.color); color[3] *= opacity;
        const [a, b] = [lum(over(color, bg)), lum(bg)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
        const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
        if (ratio < (large ? 3 : 4.5) - 0.005) out.push([`${s.color}${opacity < 1 ? ' at ' + opacity.toFixed(2) : ''} on ${bg.map(Math.round)}`, `${ratio.toFixed(2)} "${text.slice(0, 24)}"`]);
      }
      return out;
    })) if (!bad.has(pair)) bad.set(pair, `${pair}: ${sample} in ${view}`);
  });
  assert.deepEqual([...bad.values()].slice(0, 40), [], `${bad.size} colour pairs`);
});

test('on a phone every control is big enough to hit, and more so where a slip costs work', async () => {
  const bad = new Set();
  await eachView(390, 844, async view => {
    for (const b of await page.evaluate(() => [...document.querySelectorAll('button,select,input,textarea,a[href],[role="button"][tabindex="0"]')].filter(e => e.checkVisibility() && !e.closest('[inert],.skip-link')).map(e => {
      const r = e.getBoundingClientRect(), what = (e.getAttribute('onclick') || e.id || e.className).slice(0, 34);
      if (e.type === 'checkbox' || e.type === 'radio') return null;   // their labels are the target
      const costly = /confirmBtn|remove|clear|delete|Qty|step|addFP/i.test(e.getAttribute('onclick') || '');
      const need = costly ? 32 : 24;
      return r.width && (r.height < need - 0.5 || r.width < 23.5) ? `${what} ${Math.round(r.width)}x${Math.round(r.height)}` : null;
    }).filter(Boolean))) bad.add(`${view}: ${b}`);
  });
  assert.deepEqual([...bad].slice(0, 30), [], `${bad.size} in total`);
});

test('what is selected, open or unavailable is exposed, not only coloured', async () => {
  const state = (sel, attr) => page.locator(sel).first().getAttribute(attr);
  await open(1200, 900, rich());
  await page.evaluate(() => showPage('library'));
  await page.click('#lib-filters [data-filter="afv"]');
  assert.equal(await state('#lib-filters [data-filter="afv"]', 'aria-pressed'), 'true');
  assert.equal(await state('#lib-filters [data-filter="all"]', 'aria-pressed'), 'false');
  await page.click('#lib-view-filters [data-view="hero"]');
  assert.equal(await state('#lib-view-filters [data-view="hero"]', 'aria-pressed'), 'true');
  assert.equal(await state('#lib-faction-filters .pill.active', 'aria-pressed'), 'true');
  assert.equal(await state('.lib-filter-toggle', 'aria-expanded'), 'true');
  await page.click('.lib-filter-toggle');
  assert.equal(await state('.lib-filter-toggle', 'aria-expanded'), 'false');
  await page.evaluate(() => showPage('builder'));
  assert.equal(await state('#b-result [onclick="selectBuilderRole(\'unit\')"]', 'aria-pressed'), 'true');
  for (const sel of ['[onclick="toggleCostRef()"]', '[onclick="toggleBuilderBreakdown()"]']) {
    assert.equal(await state(sel, 'aria-expanded'), 'false');
    await page.click(sel);
    assert.equal(await state(sel, 'aria-expanded'), 'true');
  }
  await page.evaluate(() => { showPage('taskforces'); selectTF('tf_1'); });
  assert.equal(await state('[onclick*="\'core\'"][aria-current]', 'aria-current'), 'true');
  await page.evaluate(() => { showPage('armies'); selectArmy('army_1'); });
  assert.equal(await state('[onclick="selectBGTab(\'army_1\',\'bg_1\')"]', 'aria-current'), 'true');
  await page.evaluate(() => openAssetPickerModal('tf_1'));
  await page.locator('#modal-asset-picker .list-row').nth(1).click();
  assert.equal(await page.locator('#modal-asset-picker .list-row').nth(1).getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => { closeModal('modal-asset-picker'); openCustomTraitModal(); });
  await page.locator('.req-pill').first().click();
  assert.equal(await state('.req-pill', 'aria-pressed'), 'true');
});

// Collects what a screen reader would be told. A region counts only if it was
// already there and exposed when its text changed.
const listen = () => page.evaluate(() => {
  window.said = [];
  document.querySelectorAll('[role="status"],[role="alert"],[aria-live]').forEach(r => new MutationObserver(() => {
    if (!r.closest('[inert]') && getComputedStyle(r).display !== 'none' && r.textContent.trim()) said.push(r.textContent.trim());
  }).observe(r, { childList: true, characterData: true, subtree: true }));
});
const heard = async re => {
  try { await page.waitForFunction(s => said.some(t => new RegExp(s, 'i').test(t)), re.source, { timeout: 1500 }); } catch (e) { assert.fail(`never announced ${re}; heard ${JSON.stringify(await page.evaluate(() => said))}`); }
};
test('saving, undoing, deleting, searching and importing are announced', async () => {
  await open(1200, 900, rich());
  await listen();
  await page.evaluate(() => showPage('builder'));
  await page.fill('#b-name', 'Fresh'); await page.click('#b-save-btn'); await heard(/saved to library/);
  await page.click('#nav-undo-btn'); await heard(/undone/);
  await page.click('#tab-library');
  await page.fill('#lib-search', 'zzzz'); await heard(/no units match/);
  await page.fill('#lib-search', 'pact'); await heard(/2 units/);
  await page.click('#tab-data');
  await page.fill('#import-text', '{oops'); await heard(/not valid json/);
  await page.fill('#import-text', JSON.stringify({ app: 'laserstorm-army-builder', kind: 'faction', data: { customFactions: [{ id: 'fac_9', name: 'New', color: '#aabbcc', icon: 'flag' }] } }));
  await heard(/faction export.*1 faction/);
  await page.click('#import-btn'); await heard(/imported 1 faction/);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); openFPBGUnitModal('army_2', 'bg_2'); });
  await page.locator('#fp-unit-list button').first().click(); await heard(/added 1 unit to one/);
});
test('a missing required field is named, focused and tied to its reason', async () => {
  await page.click('#b-save-btn');
  const [id, invalid, by] = await page.evaluate(() => { const e = document.activeElement; return [e.id, e.getAttribute('aria-invalid'), document.getElementById(e.getAttribute('aria-describedby'))?.textContent]; });
  assert.deepEqual([id, invalid], ['b-name', 'true']);
  assert.match(by, /name/i);
  await page.fill('#b-name', 'X');
  assert.equal(await page.getAttribute('#b-name', 'aria-invalid'), null);
});

test('pages have a way past the navigation, a main area and headings', async () => {
  await open(1200, 900, rich());
  await page.keyboard.press('Tab');
  assert.match(await page.evaluate(() => document.activeElement.textContent), /skip/i);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);   // like a person: focus must still be there a moment later
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('main .page.active')));
  for (const p of ['builder', 'library', 'factions', 'taskforces', 'armies', 'forces', 'data']) {
    await page.click('#tab-' + p);
    assert.ok(await page.getByRole('heading').count() > 0, `${p} has no heading`);
    assert.match(await page.title(), /LaserStorm/);
  }
});

const focusName = () => page.evaluate(() => { const e = document.activeElement; return e.getAttribute('onclick') || e.id || e.tagName; });
test('focus stays with the task after renaming, switching groups, and importing', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  for (const key of ['Enter', 'Escape']) {
    await page.focus('[onclick="startBGNameEdit(\'bg_2\')"]');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.id === 'bg-name-inp-bg_2');
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
    assert.equal(await focusName(), "startBGNameEdit('bg_2')");
  }
  const tab = page.locator('[onclick^="selectBGTab"]').nth(1), code = await tab.getAttribute('onclick');
  await tab.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  assert.equal(await focusName(), code);
  await page.click('#tab-data');
  await page.fill('#import-text', JSON.stringify({ app: 'laserstorm-army-builder', kind: 'faction', data: { customFactions: [{ id: 'fac_9', name: 'New', color: '#aabbcc', icon: 'flag' }] } }));
  await page.focus('#import-btn:enabled');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  assert.equal(await focusName(), 'data-import-msg');
});
test('the first click after typing in a field on the page is not lost', async () => {
  await open(1200, 900, rich());
  const mouse = async sel => { const b = await page.locator(sel).first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); await page.waitForTimeout(60); };
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); startBGNameEdit('bg_2'); });
  await page.waitForFunction(() => document.activeElement.id === 'bg-name-inp-bg_2');
  await page.keyboard.type('Vanguard');
  await mouse('[onclick="openFPBGUnitModal(\'army_2\',\'bg_2\')"]');
  assert.ok(await page.isVisible('#modal-fp-unit'));
  await page.keyboard.press('Escape');
  await page.fill('#page-armies input[type="number"]', '750');
  await mouse('[onclick="openFPBGUnitModal(\'army_2\',\'bg_2\')"]');
  assert.ok(await page.isVisible('#modal-fp-unit'));
  const army = await page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).armies[1]);
  assert.deepEqual([army.battleGroups[0].name, army.pointsLimit], ['Vanguard', 750]);
});
test('a delete that is not confirmed gets its icon and name back', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { openTFTemplatesModal(); const real = confirmBtn; confirmBtn = (b, a) => real(b, a, 1200); });   // long enough for a busy machine
  const bin = page.locator('#modal-tf-templates [onclick*="confirmBtn"]').first(), before = await bin.innerHTML();
  await bin.click();
  assert.match(await bin.evaluate(e => e.getAttribute('aria-label') || e.textContent), /confirm.*delete/i);
  await page.waitForTimeout(1500);
  assert.equal(await bin.innerHTML(), before);
  assert.match(await bin.evaluate(e => e.getAttribute('aria-label') || e.title), /delete.*Block/i);
});
test('arrowing through the faction list never opens a dialog', async () => {
  await page.focus('#b-faction');
  await page.keyboard.press('End');
  await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => _dialogs.length), 0);
  await page.click('#b-new-faction');
  assert.ok(await page.isVisible('#modal-faction'));
});
test('the free-pick list can be searched', async () => {
  await open(390, 844, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); openFPBGUnitModal('army_2', 'bg_2'); });
  await page.fill('#fp-unit-search', 'pact rif');
  await page.waitForFunction(() => document.querySelectorAll('#fp-unit-list .list-row').length === 1);
  await page.fill('#fp-unit-search', 'zzzz');
  await page.waitForFunction(() => /no units/i.test(document.querySelector('#fp-unit-list').textContent));
});
test('the current page is in view in the phone navigation, and a short screen is not all header', async () => {
  await open(390, 844, rich());
  await page.evaluate(() => showPage('data'));
  const inView = await page.evaluate(() => { const t = document.querySelector('#tab-data').getBoundingClientRect(), n = document.querySelector('.nav-tabs').getBoundingClientRect(); return t.left >= n.left - 1 && t.right <= n.right + 1; });
  assert.ok(inView);
  await open(320, 256, rich());
  await page.evaluate(() => { _unsavedJSON = 'x'; _showUnsavedNotice(); scrollTo(0, 600); });
  assert.ok(await page.evaluate(() => document.querySelector('header').getBoundingClientRect().bottom) < 130);
});
test('looking at everything changes nothing that is stored', async () => {
  const saved = JSON.stringify({ schemaVersion: 1, ...rich() });
  await eachView(1200, 900, async () => {});
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('ls_army_builder'))), JSON.parse(saved));
});

// ------------------------------------------------------------- second review
test('on a touch screen the first tap after typing is not lost either', async () => {
  await open(390, 844, rich(), { hasTouch: true, isMobile: true });
  const tap = async sel => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(60); const b = await page.locator(sel).first().boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(120); };
  const add = '[onclick="openFPBGUnitModal(\'army_2\',\'bg_2\')"]';
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); startBGNameEdit('bg_2'); });
  await page.waitForFunction(() => document.activeElement.id === 'bg-name-inp-bg_2');
  await page.keyboard.type('Vanguard');
  await tap(add);
  assert.ok(await page.isVisible('#modal-fp-unit'));
  await page.evaluate(() => closeFPUnitModal());
  await page.locator('#page-armies input[type="number"]').focus();
  await page.fill('#page-armies input[type="number"]', '900');
  await tap('[onclick="stepArmyPtsLimit(\'army_2\',50)"]');
  const army = await page.evaluate(() => state.armies[1]);
  assert.deepEqual([army.battleGroups[0].name, army.pointsLimit], ['Vanguard', 950]);
});
test('a delete pressed straight after typing stays armed through the redraw', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); startBGNameEdit('bg_2'); });
  await page.waitForFunction(() => document.activeElement.id === 'bg-name-inp-bg_2');
  await page.keyboard.type('Vanguard');
  const clear = page.locator('[onclick*="clearBG(\'army_2\'"]').first();
  const b = await clear.boundingBox();
  await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(80);
  assert.equal(await clear.textContent(), 'CONFIRM');
  await clear.click();
  assert.equal(await page.evaluate(() => state.armies[1].battleGroups[0].entries.length), 0);
});
test('the "not saved" notice stays on screen in every phone position', async () => {
  for (const [w, h] of [[844, 390], [740, 360], [667, 375], [390, 844]]) {
    await open(w, h, rich());
    await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); _unsavedJSON = 'x'; _showUnsavedNotice(); scrollTo(0, 500); });
    const r = await page.evaluate(() => { const b = document.getElementById('unsaved-banner').getBoundingClientRect(); return [b.top, b.bottom]; });
    assert.ok(r[0] >= 0 && r[1] <= h, `${w}x${h}: ${r}`);
  }
});
test('focus survives setting a points target, removing an entry and choosing a symbol', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  const where = () => page.evaluate(() => { const e = document.activeElement; return [e.tagName, e.id || e.getAttribute('onclick') || e.getAttribute('aria-label') || '']; });
  const input = '#page-armies input[type="number"]';
  await page.focus(input); await page.keyboard.type('5'); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  assert.equal((await where())[0], 'INPUT');
  await page.keyboard.type('5'); await page.keyboard.press('Tab'); await page.waitForTimeout(80);
  assert.match((await where())[1], /stepArmyPtsLimit\('army_2',50\)/);
  await page.locator('[onclick^="openBGSymbolPicker"]').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  await page.locator('[onclick^="setBGSymbol"]').nth(3).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  assert.match((await where())[1], /openBGSymbolPicker/);
  await page.locator('[onclick^="removeFPEntry"]').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  assert.equal((await where())[1], 'Pact Rifles');
});
test('each field carries its own label', async () => {
  await open(1200, 900, rich());
  const expected = {
    [`showPage('builder')`]: { 'b-name': 'Unit Name', 'b-class': 'Class', 'b-faction': 'Faction', 'b-unit-size': 'Size', 'b-description': 'Description', 'b-speed': 'Speed', 'b-morale': 'Morale' },
    [`openNewTFModal()`]: { 'tf-new-name': 'Task Force Name', 'tf-commander': 'Commander', 'tf-notes': 'Notes|Description', 'tf-points-limit': 'Points' },
    [`openNewArmyModal()`]: { 'army-new-name': 'Army Name', 'army-faction': 'Faction', 'army-bg-count': 'Battle Groups', 'army-points-limit': 'Points', 'army-notes': 'Notes|Description' },
    [`openNewForceModal()`]: { 'force-new-name': 'Name', 'force-ag-count': 'Army Groups', 'force-points-target': 'Points' },
    [`openCustomTraitModal()`]: { 'ct-name': 'Name', 'ct-cost': 'Cost', 'ct-type': 'Type', 'ct-req-trait': 'Requires Trait', 'ct-description': 'Description', 'ct-stackcap': 'Stack cap' },
    [`openCompareArmiesModal('army_1')`]: { 'cmp-army-a': 'Army', 'cmp-army-b': 'Army' },
  };
  for (const [code, fields] of Object.entries(expected)) {
    await page.evaluate(code);
    for (const [id, name] of Object.entries(fields)) {
      const got = await page.evaluate(id => { const e = document.getElementById(id); return e ? e.getAttribute('aria-label') || [...e.labels].map(l => l.textContent).join(' ') : 'NO SUCH FIELD'; }, id);
      assert.match(got, new RegExp(name, 'i'), id);
    }
    await page.evaluate(() => { while (_dialogs.length) closeModal(_dialogs.at(-1).id); });
  }
});
test('steppers go the way they say, and repeated buttons say whose they are', async () => {
  await open(1200, 900, rich());
  const qty = () => page.evaluate(() => state.armies[1].battleGroups[0].entries[0].qty);
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  const card = page.getByRole('group', { name: 'Regular Infantry' }).first(), start = await qty();
  await card.getByRole('button', { name: 'More' }).click(); assert.equal(await qty(), start + 1);
  await card.getByRole('button', { name: 'Fewer' }).click(); assert.equal(await qty(), start);
  await page.evaluate(() => showPage('library'));
  const del = page.getByRole('group', { name: 'Pact Rifles' }).getByRole('button', { name: 'Delete' });
  await del.click();
  assert.match(await page.locator('[aria-label^="Confirm"]').getAttribute('aria-label'), /Pact Rifles/);
  await page.evaluate(() => { showPage('taskforces'); selectTF('tf_1'); openTransportPickerTF('tf_1', 'slot_1'); });
  const rows = page.locator('#modal-transport [role="button"]');
  await rows.first().click();
  assert.equal(await rows.first().getAttribute('aria-pressed'), 'true');
});
test('filter results, an empty search, the export count and removals are announced', async () => {
  await open(1200, 900, rich());
  await listen();
  await page.click('#tab-library');
  await page.click('#lib-filters [data-filter="beh"]'); await heard(/\d+ units?/);
  await page.evaluate(() => { said.length = 0; showPage('armies'); selectArmy('army_2'); openFPBGUnitModal('army_2', 'bg_2'); });
  await page.fill('#fp-unit-search', 'zzzz'); await heard(/no units match/);
  await page.keyboard.press('Escape');
  await page.locator('[onclick^="removeFPEntry"]').first().click(); await heard(/removed regular infantry/);
  await page.click('#tab-data');
  await page.click('[onclick="exportSelectAll()"]'); await heard(/selected/);
  await page.locator('.exp-cat-name').first().click();
  assert.equal(await page.locator('.exp-cat-name').first().getAttribute('aria-expanded'), 'true');
});
test('placeholders and the edges of fields can be seen', async () => {
  await open(1200, 900, rich());
  const ratios = await page.evaluate(() => {
    const parse = c => c.match(/[\d.]+/g).map(Number), lum = c => c.slice(0, 3).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    return [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([type=color]),select,textarea')].map(e => {
      const s = getComputedStyle(e), bg = parse(s.backgroundColor), ph = getComputedStyle(e, '::placeholder');
      return [e.id || e.placeholder, e.placeholder ? ratio(parse(ph.color), bg) * +ph.opacity : 9, ratio(parse(s.borderTopColor), [22, 27, 34])];
    }).filter(([, a, b]) => a < 4.5 || b < 3);
  });
  assert.deepEqual(ratios, []);
});
test('every detail view has a heading with its name, and an unchanged rename is not a change', async () => {
  await open(1200, 900, rich());
  for (const [code, name] of [[`showPage('factions');showFactionDetail('fac_1')`, 'Pact'], [`showPage('taskforces');selectTF('tf_1')`, 'First'], [`showPage('armies');selectArmy('army_1')`, 'Host'], [`showPage('forces');selectForce('ef_1')`, 'Push']]) {
    await page.evaluate(code);
    assert.ok(await page.getByRole('heading', { name }).count() > 0, name);
  }
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); startBGNameEdit('bg_2'); });
  await page.waitForFunction(() => document.activeElement.id === 'bg-name-inp-bg_2');
  const steps = await page.evaluate(() => _undoStack.length);
  await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => _undoStack.length), steps);
});

// -------------------------------------------------------------- final review
const armies = () => page.evaluate(() => state.armies.map(a => a.name));
const POINTS = '#army-pts-target', DELETE = '#page-armies [onclick*="deleteArmy(\'army_2\')"]';
test('a delete that was asked for and then left alone can never be confirmed by typing elsewhere', async () => {
  for (const keys of [['1500', 'Enter', 'Enter'], ['1500', 'Enter', 'Space'], ['1500', 'Tab', 'Enter', 'Enter'], ['ArrowUp', 'Space'], ['1500', 'Enter', 'Tab', 'Enter']]) {
    await open(1200, 900, rich());
    await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
    const before = await armies();
    await page.locator(DELETE).first().click();
    await page.click(POINTS);
    for (const k of keys) { if (/^\d/.test(k)) await page.keyboard.type(k); else await page.keyboard.press(k); await page.waitForTimeout(70); }
    assert.deepEqual(await armies(), before, keys.join(' '));
    assert.doesNotMatch(await page.locator(DELETE).first().textContent(), /confirm|delete\?/i, keys.join(' '));
  }
});
test('the button pressed straight after typing is the one that stays armed', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  await page.click(POINTS); await page.keyboard.type('1500');
  const press = async sel => { const b = await page.locator(sel).first().boundingBox(); await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(80); };
  await page.evaluate(() => confirmBtn(document.querySelector('#page-builder [onclick*="resetBuilder"]'), () => {}));   // another one, asked earlier
  await press(DELETE);
  assert.match(await page.locator(DELETE).first().getAttribute('aria-label'), /^Confirm/);
  assert.equal((await armies()).length, 2);
  await press(DELETE);
  assert.equal((await armies()).length, 1);
});
test('starting a rename straight after another edit keeps both', async () => {
  for (const touch of [false, true]) {
    await open(touch ? 390 : 1200, 844, rich(), touch ? { hasTouch: true, isMobile: true } : {});
    const press = async sel => {
      await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(50);
      const b = await page.locator(sel).first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      if (touch) await page.touchscreen.tap(x, y); else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); }
      await page.waitForTimeout(120);
    };
    await page.evaluate(() => { bgViewMode = 'flat'; showPage('armies'); selectArmy('army_2'); });
    const ids = await page.evaluate(() => state.armies[1].battleGroups.map(g => g.id));
    await page.locator(POINTS).focus(); await page.fill(POINTS, '900');
    for (const [i, name] of ['Alpha', 'Bravo'].entries()) {
      await press(`[onclick="startBGNameEdit('${ids[i]}')"]`);
      assert.equal(await page.evaluate(() => document.activeElement.id), `bg-name-inp-${ids[i]}`);
      await page.keyboard.press('Control+a'); await page.keyboard.type(name);
    }
    await page.keyboard.press('Enter'); await page.waitForTimeout(80);
    const a = await page.evaluate(() => JSON.parse(localStorage.getItem('ls_army_builder')).armies[1]);
    assert.deepEqual([a.pointsLimit, a.battleGroups[0].name, a.battleGroups[1].name], [900, 'Alpha', 'Bravo'], touch ? 'touch' : 'mouse');
  }
});
test('a right-click without a release does not leave an edit stuck', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); startBGNameEdit('bg_2'); });
  await page.waitForFunction(() => document.activeElement.id === 'bg-name-inp-bg_2');
  await page.locator('#bg-name-inp-bg_2').dispatchEvent('mousedown', { button: 2 });
  await page.keyboard.type('Alpha'); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  assert.equal(await page.locator('#bg-name-inp-bg_2').count(), 0);
  assert.equal(await page.evaluate(() => state.armies[1].battleGroups[0].name), 'Alpha');
});
test('removing the last entry leaves focus in its group', async () => {
  await open(1200, 900, rich());
  await page.evaluate(() => { showPage('armies'); selectArmy('army_2'); });
  for (let i = 0; i < 2; i++) { await page.locator('[onclick^="removeFPEntry"]').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(70); }
  assert.ok(await page.evaluate(() => state.armies[1].battleGroups[0].entries.length === 0 && !!document.activeElement.closest('[data-group="bg_2"]')));
});
