// Browser test of the Portfoliify sidebar with a realistic portfolio: setting up from the sidebar, the dashboard
// with a holding that has no price, holdings with hostile company text, adding purchases (invalid and valid, also
// opened on the Add Stock tab), the lots, recording a sale, the analysis tab and switching the currency. The mock does
// not evaluate GOOGLEFINANCE, so the test writes the prices Google Sheets would show.
//
// Requires Playwright with Chromium: npx playwright install chromium
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';
import { loadPlaywright } from '../tools/ui-harness.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const pw = loadPlaywright();

async function openUi(browser, rt, ui, viewport = { width: 300, height: 1400 }) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  const host = [];
  page.on('pageerror', e => errors.push(`page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
  page.on('dialog', d => {
    errors.push(`unexpected browser dialog: ${d.message()}`);
    d.dismiss();
  });
  let inflight = 0;
  await page.exposeBinding('__gasCall', async (_source, name, argsJson) => {
    inflight++;
    try {
      const value = rt.callFromClient(name, ...JSON.parse(argsJson));
      for (const p of rt.state.clientProblems.splice(0)) errors.push(`unsendable: ${p.problems.join('; ')}`);
      return JSON.stringify({ ok: true, value: value === undefined ? null : value });
    } catch (e) {
      if (/TypeError|ReferenceError|is not a function|is not defined/.test(`${e.name} ${e.message}`)) errors.push(`server bug: ${name}: ${e.message}`);
      return JSON.stringify({ ok: false, error: e.message });
    } finally {
      inflight--;
    }
  });
  await page.exposeBinding('__gasHost', async (_source, action) => {
    host.push(action);
  });
  const names = JSON.stringify(rt.functionNames().filter(n => !n.endsWith('_')));
  const bridge = `<script>(function () {
    function runner(onOk, onFail) {
      var r = { withSuccessHandler: function (f) { return runner(f, onFail); }, withFailureHandler: function (f) { return runner(onOk, f); } };
      ${names}.forEach(function (n) {
        r[n] = function () {
          window.__gasCall(n, JSON.stringify([].slice.call(arguments))).then(function (raw) {
            var res = JSON.parse(raw);
            setTimeout(function () { if (res.ok) { if (onOk) onOk(res.value); } else if (onFail) { onFail(new Error(res.error)); } }, 0);
          });
        };
      });
      return r;
    }
    window.google = { script: { run: runner(null, null), host: { close: function () { window.__gasHost('close'); } } } };
  })();</script>`;
  await page.setContent(ui.html.replace(/<head[^>]*>/i, m => m + bridge), { waitUntil: 'load' });
  const settle = async () => {
    await page.waitForTimeout(150);
    for (let i = 0; i < 200 && inflight > 0; i++) await page.waitForTimeout(50);
    await page.waitForTimeout(250);
  };
  await settle();
  return { page, errors, host, settle };
}


const PRICES = rt => rt.eval(`(() => {
  const sheet = SpreadsheetApp.getActive().getSheetByName('Portfolio');
  sheet.getRange('E2').setValue(180);
  sheet.getRange('F2').setValue(1800);
  sheet.getRange('E3').setValue('#N/A');
  sheet.getRange('E4').setValue(210);
  sheet.getRange('F4').setValue(1680);
})()`);

test('the sidebar sets up the portfolio, shows the dashboard and holdings, adds purchases and records a sale', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { timeZone: 'America/New_York', selection: 'Sheet1!A1' });
  rt.open('FULL');
  rt.call('openSidebar');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, rt.lastUi());
    const text = selector => page.textContent(selector);

    // Nothing is set up yet: the sidebar offers it, lists what is missing and creates nothing by itself.
    assert.equal(await page.isVisible('#setupSection'), true);
    assert.match(await text('#missingSheets'), /Portfolio, Transactions, Dividends, Analysis, Cost Basis Lots, Realised Gains/);
    assert.deepEqual(rt.sheetNames(), ['Sheet1']);
    await page.click('#setupButton');
    await settle();
    assert.match(await text('#setupResult'), /Created the Portfolio sheet with 3 example holdings/);
    assert.equal(await page.isVisible('#setupSection'), false, 'the setup card disappears once the sheets exist');
    assert.equal(rt.callFromClient('getMissingSheets').length, 0);

    // Dashboard with one holding that has no price, in the document currency (NGN)
    PRICES(rt);
    await page.click('#updatePricesButton');
    await settle();
    assert.match(await text('#dashboardResult'), /Checked 3 holding\(s\).*No price for: GOOGL/);
    assert.match(await text('#priceWarning'), /No price for 1 holding \(GOOGL\)\. They are left out of the value, the cost and the gain/);
    assert.equal(await text('#totalValue'), '₦3,480.00');
    assert.equal(await text('#totalHoldings'), '3');
    assert.equal(await text('#totalDividends'), '₦2.50');
    assert.match(await text('#totalGainLoss'), /^₦/);

    // Holdings: a priced and an unpriced holding, hostile company text is shown as text
    rt.eval("SpreadsheetApp.getActive().getSheetByName('Portfolio').getRange('B2').setValue(\"'<img src=x onerror=window.pwned=1>Apple\")");
    await page.click('.tab[data-tab="holdings"]');
    await settle();
    assert.equal(await page.locator('#holdingsContainer .stock-item').count(), 3);
    assert.equal(await page.locator('#holdingsContainer img').count(), 0);
    assert.equal(await page.evaluate(() => window.pwned), undefined);
    assert.match(await text('#holdingsContainer'), /<img src=x onerror=window\.pwned=1>Apple/);
    assert.match(await text('#holdingsContainer'), /GOOGL[\s\S]*no price[\s\S]*Market Value: not available/);
    assert.match(await text('#holdingsContainer'), /AAPL[\s\S]*₦180\.00[\s\S]*Units: 10 · avg cost ₦150\.50[\s\S]*₦295\.00 \(19\.60%\)/);

    // Add Stock: invalid first, then valid (the error stays on screen, nothing is written)
    await page.click('.tab[data-tab="add-stock"]');
    assert.match(await page.inputValue('#purchaseDate'), /^\d{4}-\d{2}-\d{2}$/);
    await page.fill('#stockSymbol', 'bad"sym');
    await page.fill('#shares', '2');
    await page.fill('#purchasePrice', '100');
    await page.click('#addStockButton');
    await settle();
    assert.match(await text('#addStockResult'), /Enter a valid ticker symbol/);
    assert.equal(rt.values('Cost Basis Lots').length, 4, 'nothing was added');
    await page.fill('#stockSymbol', 'aapl');
    await page.fill('#shares', '10');
    await page.fill('#purchasePrice', '170');
    await page.fill('#fees', '5');
    await page.fill('#purchaseDate', '2026-03-10');
    await page.click('#addStockButton');
    await settle();
    assert.match(await text('#addStockResult'), /Added 10 shares of AAPL at ₦170\.00 as lot LOT-0004\. Average cost is now ₦160\.50 per unit/);
    assert.equal(await page.inputValue('#stockSymbol'), '', 'the form is cleared after a purchase');
    assert.deepEqual(rt.values('Portfolio')[1].slice(2, 4), [20, 160.5]);

    // Lots tab: lots as text with their dates, then a sale
    await page.click('.tab[data-tab="lots"]');
    await settle();
    assert.match(await text('#lotsContainer'), /AAPL[\s\S]*2 lots · 20 open units[\s\S]*LOT-0001 · \d{4}-\d{2}-\d{2}[\s\S]*10\/10 @ ₦150\.50[\s\S]*LOT-0004 · 2026-03-10[\s\S]*10\/10 @ ₦170\.50/);
    await page.fill('#sellSymbol', 'aapl');
    await page.fill('#sellShares', '25');
    await page.fill('#sellPrice', '200');
    await page.click('#recordSaleButton');
    await settle();
    assert.match(await text('#sellResult'), /Recorded lots hold 20 units of AAPL, which is less than the 25 you tried to sell\. Nothing was changed/);
    await page.fill('#sellShares', '12');
    await page.selectOption('#sellMethod', 'HIFO');
    await page.click('#recordSaleButton');
    await settle();
    assert.match(await text('#sellResult'), /Realised gain on this sale[\s\S]*Sold 12 units of AAPL from 2 lots using HIFO/);
    assert.match(await text('#sellResult'), /LOT-0004: 10 units at ₦170\.50 → ₦\d+\.\d{2} \(\d+ days held\)/);
    assert.match(await text('#sellResult'), /8 units of AAPL still open/);
    assert.equal(rt.values('Portfolio')[1][2], 8);
    assert.equal(rt.values('Transactions').at(-1)[1], 'SELL');
    assert.match(await text('#lotsContainer'), /1 lot|2 lots/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('the Add Stock menu opens on its tab; Analysis shows sectors, gains and dividends; the currency can be changed', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { timeZone: 'America/New_York', selection: 'Sheet1!A1' });
  assert.equal(rt.call('setupPortfolioSheets').success, true);
  PRICES(rt);
  rt.open('FULL');
  rt.call('addStockDialog');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, rt.lastUi());
    const text = selector => page.textContent(selector);
    assert.equal(await page.isVisible('#add-stock-tab'), true, 'the menu item opens the Add Stock tab');
    assert.equal(await page.isVisible('#setupSection'), false);

    await page.click('.tab[data-tab="analysis"]');
    await settle();
    assert.match(await text('#allocationContainer'), /Technology[\s\S]*₦3,480\.00[\s\S]*100\.0%/);
    assert.match(await text('#allocationContainer'), /Left out \(no price\): GOOGL/);
    assert.match(await text('#gainsContainer'), /₦0\.00[\s\S]*Realised[\s\S]*Unrealised[\s\S]*AAPL[\s\S]*Dividends: ₦2\.50 · yield on cost 0\.17%/);
    assert.match(await text('#gainsContainer'), /No usable price for GOOGL/);
    assert.match(await text('#dividendsContainer'), /Total Dividend Income[\s\S]*₦2\.50[\s\S]*Last 12 months[\s\S]*AAPL[\s\S]*₦0\.25\/unit/);

    // Currency
    await page.click('.tab[data-tab="dashboard"]');
    await page.selectOption('#currencySelect', 'USD');
    await page.click('button:has-text("Apply currency")');
    await settle();
    assert.match(await text('#currencyResult'), /Amounts now display as \$1,234,567\.89/);
    assert.equal(await text('#totalValue'), '$3,480.00');
    assert.deepEqual(await page.$$eval('.currency-code', nodes => [...new Set(nodes.map(node => node.textContent))]), ['USD']);
    assert.equal(rt.values('Portfolio')[0][6], 'Gain/Loss (USD)');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
