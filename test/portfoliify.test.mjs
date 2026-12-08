// Unit tests for Portfoliify: setup, purchases, lots, sales, currency, portfolio math, allocation,
// dividends and price checks, run against the in-memory Apps Script runtime (spreadsheet time zone:
// America/New_York). The mock does not evaluate formulas, so tests write numbers into Current Price
// where Google Sheets would show the GOOGLEFINANCE result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const TIME_ZONE = 'America/New_York';
const dayKey = date => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(date);
const isDate = value => Object.prototype.toString.call(value) === '[object Date]';
const HEADERS = ['Symbol', 'Company Name', 'Shares', 'Avg Cost Basis', 'Current Price', 'Market Value', 'Gain/Loss (NGN)', 'Gain/Loss %', 'Sector', 'Last Updated'];
const TRANSACTION_HEADERS = ['Date', 'Type', 'Symbol', 'Shares', 'Price', 'Total Value', 'Fees', 'Notes'];
const LOT_HEADERS = ['Lot ID', 'Symbol', 'Purchase Date', 'Shares', 'Price per Share', 'Fees', 'Cost Basis (NGN)', 'Remaining Shares', 'Status', 'Notes'];
const DIVIDEND_HEADERS = ['Date', 'Symbol', 'Dividend Per Share', 'Shares Owned', 'Total Dividend', 'Yield %', 'Notes'];
const ny = (y, m, d) => new Date(Date.UTC(y, m - 1, d, y === 2026 && m > 3 && m < 11 ? 4 : 5)); // midnight New York
const plain = value => JSON.parse(JSON.stringify(value));
const numberFormat = (rt, sheet, a1) => rt.eval(`SpreadsheetApp.getActive().getSheetByName('${sheet}').getRange('${a1}').getNumberFormat()`);

/** A spreadsheet after Setup Portfolio. */
function setUp() {
  const rt = createAddonRuntime(SRC, { timeZone: TIME_ZONE });
  assert.equal(rt.call('setupPortfolioSheets').success, true);
  return rt;
}

/** A portfolio whose prices are already calculated (as GOOGLEFINANCE would show them), without lots. */
function pricedPortfolio(rows, extra = {}) {
  return createAddonRuntime(SRC, {
    timeZone: TIME_ZONE,
    spreadsheet: {
      name: 'Portfolio',
      sheets: {
        Portfolio: [HEADERS, ...rows],
        Transactions: [TRANSACTION_HEADERS],
        Dividends: [DIVIDEND_HEADERS],
        ...extra,
      },
    },
  });
}

/** A spreadsheet with a portfolio, its lots and a realised-gains sheet, built by hand. */
function withLots(lots, holdingRows) {
  const rt = pricedPortfolio(holdingRows, {
    'Cost Basis Lots': [LOT_HEADERS, ...lots],
    'Realised Gains': [['Sale Date', 'Symbol', 'Lot ID', 'Lot Purchase Date', 'Shares Sold', 'Sale Price', 'Proceeds (NGN)', 'Cost of Shares Sold (NGN)', 'Realised Gain (NGN)', 'Holding Days']],
  });
  rt.eval("PropertiesService.getDocumentProperties().setProperty('PORTFOLIIFY_LOT_SEQ', '10')");
  return rt;
}

const PRICED = [
  ['AAPL', 'Apple', 20, 160.5, 180, 3600, 390, 0.1215, 'Technology', ''],
  ['MSFT', 'Microsoft', 8, 200.5, 210, 1680, 76, 0.0474, 'Technology', ''],
  ['XOM', 'Exxon', 10, 100, 95.5, 955, -45, -0.045, 'Energy', ''],
  ['GOOGL', 'Alphabet', 5, 120.6, '#N/A', '', '', '', 'Communication Services', ''],
  ['TYPO', 'Bad row', 'abc', 10, 50, '', '', '', 'Unknown', ''],
];

test('Setup Portfolio creates six sheets with labelled examples, lots that match them, live price formulas and working analysis formulas', () => {
  const rt = createAddonRuntime(SRC, { timeZone: TIME_ZONE });
  rt.open('FULL');
  rt.call('setupPortfolio');
  assert.equal(rt.state.alerts.at(-1).title, 'Setup Complete');
  assert.deepEqual(rt.sheetNames().slice(1), ['Portfolio', 'Transactions', 'Dividends', 'Cost Basis Lots', 'Realised Gains', 'Analysis']);
  const portfolio = rt.values('Portfolio');
  assert.deepEqual(portfolio[0], HEADERS, 'the gain column carries the document currency');
  assert.ok(portfolio.slice(1).every(row => /\(example\)/.test(row[1])));
  assert.ok(rt.values('Transactions').slice(1).every(row => /^Example/.test(row[7])));
  assert.ok(rt.values('Dividends').slice(1).every(row => /^Example/.test(row[6])));
  const lots = rt.values('Cost Basis Lots');
  assert.deepEqual(lots[0], LOT_HEADERS);
  assert.deepEqual(lots.slice(1).map(row => [row[0], row[1], row[3], row[6], row[7], row[9]]), [
    ['LOT-0001', 'AAPL', 10, 1505, 10, 'Example'], ['LOT-0002', 'GOOGL', 5, 603, 5, 'Example'], ['LOT-0003', 'MSFT', 8, 1604, 8, 'Example'],
  ], 'the example lots agree with the example purchases and holdings (average cost 150.50 = 1505 / 10)');
  const formulas = rt.formulas('Portfolio').filter(f => f.row === 2).map(f => f.formula);
  assert.deepEqual(formulas, ['=GOOGLEFINANCE(A2,"price")', '=IFERROR(C2*E2,"")', '=IF(F2="","",F2-C2*D2)', '=IF(OR(F2="",C2*D2=0),"",(F2-C2*D2)/(C2*D2))']);
  assert.ok(isDate(portfolio[1][9]), 'Last Updated is a timestamp, not =NOW()');
  const example = rt.values('Transactions')[1][0];
  assert.ok(isDate(example) && dayKey(example) < dayKey(new Date()), 'example dates are relative to today');
  assert.equal(numberFormat(rt, 'Portfolio', 'D2'), '"₦"#,##0.00');
  const analysis = rt.formulas('Analysis').map(f => f.formula);
  assert.ok(analysis.includes('=SUMPRODUCT(Portfolio!C2:C,Portfolio!D2:D)'));
  assert.ok(!analysis.some(formula => formula.includes('C:C*Portfolio!D:D')), 'the formula Sheets cannot calculate is gone');
  assert.ok(analysis.some(formula => formula.startsWith('=IFERROR(QUERY(Portfolio!A2:I')), 'sector allocation is filled by a formula');

  // Running setup again never changes or erases anything, and never asks.
  rt.setValues('Portfolio', [...rt.values('Portfolio'), ['MYREAL', 'My real stock', 1, 1]]);
  rt.setValues('Cost Basis Lots', [...rt.values('Cost Basis Lots'), ['LOT-0004', 'MYREAL', ny(2026, 1, 5), 1, 1, 0, 1, 1, 'Open', '']]);
  rt.setValues('Realised Gains', [...rt.values('Realised Gains'), [ny(2026, 2, 1), 'AAPL', 'LOT-0001', ny(2026, 1, 5), 1, 200, 200, 150, 50, 27]]);
  const alertsBefore = rt.state.alerts.length;
  rt.call('setupPortfolio');
  assert.equal(rt.state.alerts.length, alertsBefore + 1);
  assert.equal(rt.state.alerts.at(-1).title, 'Setup Complete');
  assert.match(rt.state.alerts.at(-1).prompt, /Kept your existing Portfolio sheet/);
  assert.doesNotMatch(rt.state.alerts.at(-1).prompt, /erase/i);
  assert.ok(rt.values('Portfolio').some(row => row[0] === 'MYREAL'), 'holdings are kept');
  assert.equal(rt.values('Cost Basis Lots').length, 5, 'lots are kept');
  assert.equal(rt.values('Realised Gains').length, 2, 'realised gains are kept');
  assert.equal(rt.values('Dividends').length, 2);
  assert.deepEqual(rt.callFromClient('getMissingSheets'), []);
});

test('setup repairs the broken Analysis formulas of version 1.0 and leaves other Analysis sheets alone', () => {
  const rt = createAddonRuntime(SRC, {
    timeZone: TIME_ZONE,
    spreadsheet: { name: 'Old', sheets: { Analysis: [['Portfolio Summary'], ['Total Portfolio Value:', '=SUM(Portfolio!F:F)'], ['Total Invested:', '=SUM(Portfolio!C:C*Portfolio!D:D)']] } },
  });
  assert.match(rt.call('setupPortfolioSheets').message, /Repaired the formulas of the Analysis sheet/);
  assert.equal(rt.formulas('Analysis').find(f => f.row === 3 && f.col === 2).formula, '=SUMPRODUCT(Portfolio!C2:C,Portfolio!D2:D)');
  assert.match(rt.call('setupPortfolioSheets').message, /Kept your existing Analysis sheet/);
});

test('adding a new stock writes the holding, its own lot and a dated BUY transaction in the spreadsheet time zone', () => {
  const rt = setUp();
  const result = rt.callFromClient('addStock', { symbol: ' nvda ', companyName: '', shares: '4', price: '100', fees: '2', sector: 'Technology', date: '2026-03-10', notes: '=1+1' });
  assert.equal(result.success, true, result.error);
  assert.equal(result.lotId, 'LOT-0004');
  assert.match(result.message, /Added 4 shares of NVDA at ₦100\.00 as lot LOT-0004\. Average cost is now ₦100\.50/);
  const portfolio = rt.values('Portfolio');
  const row = portfolio.find(r => r[0] === 'NVDA');
  assert.deepEqual(row.slice(2, 4), [4, 100.5]);
  assert.equal(row[8], 'Technology');
  const rowNumber = portfolio.indexOf(row) + 1;
  const formulas = rt.formulas('Portfolio').filter(f => f.row === rowNumber).map(f => f.formula);
  assert.ok(formulas.includes(`=IFERROR(GOOGLEFINANCE(A${rowNumber},"name"),A${rowNumber})`), 'an empty company name is looked up');
  assert.ok(formulas.includes(`=GOOGLEFINANCE(A${rowNumber},"price")`), 'the symbol is read from the cell, never pasted into the formula');
  assert.equal(numberFormat(rt, 'Portfolio', `E${rowNumber}`), '"₦"#,##0.00', 'new rows are formatted in the document currency');
  const transaction = rt.values('Transactions').at(-1);
  assert.deepEqual(transaction.slice(1), ['BUY', 'NVDA', 4, 100, 400, 2, '=1+1']);
  assert.equal(dayKey(transaction[0]), '2026-03-10', 'midnight in the spreadsheet time zone, not midnight UTC');
  const lot = rt.values('Cost Basis Lots').at(-1);
  assert.deepEqual([lot[0], lot[1], lot[3], lot[4], lot[5], lot[6], lot[7], lot[8], lot[9]], ['LOT-0004', 'NVDA', 4, 100, 2, 402, 4, 'Open', '=1+1']);
  assert.equal(dayKey(lot[2]), '2026-03-10');
  assert.deepEqual(rt.formulas('Transactions').filter(f => f.formula === '=1+1' || f.formula === '=1+1'), [], 'notes starting with = stay text');
  assert.equal(rt.formulas('Cost Basis Lots').length, 0, 'notes in the lot stay text too');
});

test('buying more of a holding updates shares and the weighted average cost and adds a lot', () => {
  const rt = setUp();
  const result = rt.callFromClient('addStock', { symbol: 'aapl', shares: 10, price: 170, fees: 5, sector: 'Healthcare' });
  assert.equal(result.success, true, result.error);
  const aapl = rt.values('Portfolio').filter(r => r[0] === 'AAPL');
  assert.equal(aapl.length, 1, 'no duplicate row');
  assert.deepEqual(aapl[0].slice(2, 4), [20, 160.5], '(10 x 150.50 + 10 x 170 + 5) / 20');
  assert.equal(aapl[0][8], 'Technology', 'an existing sector is kept');
  assert.ok(isDate(aapl[0][9]));
  assert.equal(dayKey(rt.values('Transactions').at(-1)[0]), dayKey(new Date()), 'the purchase date defaults to today');
  const lots = rt.values('Cost Basis Lots').filter(row => row[1] === 'AAPL');
  assert.deepEqual(lots.map(row => [row[0], row[3], row[6]]), [['LOT-0001', 10, 1505], ['LOT-0004', 10, 1705]], 'the example lot is not touched and the purchase is its own lot');
  assert.doesNotMatch(result.message, /opening|lot LOT-0005/);
});

test('shares typed straight into the Portfolio sheet become an opening-balance lot, so nothing is lost and sales are costed right', () => {
  const rt = pricedPortfolio([['AAPL', 'Apple', 10, 150, 180, 1800, 300, 0.2, 'Technology', '']]);
  const result = rt.callFromClient('addStock', { symbol: 'AAPL', shares: 5, price: 200, fees: 0, date: '2026-03-10' });
  assert.equal(result.success, true, result.error);
  assert.match(result.message, /The 10 units already in the Portfolio sheet were recorded as lot LOT-0001/);
  assert.deepEqual(rt.values('Portfolio')[1].slice(2, 4), [15, (10 * 150 + 5 * 200) / 15], 'the 10 shares already held are kept');
  const lots = rt.values('Cost Basis Lots');
  assert.deepEqual(lots.slice(1).map(row => [row[0], row[3], row[4], row[9]]), [['LOT-0001', 10, 150, 'Opening balance from the Portfolio sheet'], ['LOT-0002', 5, 200, '']]);
  assert.equal(lots[1][2], '', 'the opening lot has no date');

  // Selling uses the opening lot at the row's own average cost.
  const sale = rt.callFromClient('sellShares', { symbol: 'AAPL', shares: 4, price: 190, method: 'FIFO', date: '2026-03-20' });
  assert.equal(sale.success, true, sale.error);
  assert.equal(sale.realisedGain, 4 * 190 - 4 * 150);
  assert.deepEqual(rt.values('Portfolio')[1].slice(2, 4), [11, (6 * 150 + 5 * 200) / 11]);
});

test('invalid purchases are rejected with a message and change nothing; a symbol cannot carry a formula', () => {
  const rt = setUp();
  const before = [rt.values('Portfolio').length, rt.values('Transactions').length, rt.values('Cost Basis Lots').length];
  const base = { symbol: 'AMZN', shares: 1, price: 100, fees: 0, date: '2026-01-05' };
  const cases = [
    [{ symbol: 'X"Y' }, /valid ticker symbol/],
    [{ symbol: 'A"),HYPERLINK("http://evil.example","x' }, /valid ticker symbol/],
    [{ symbol: '=1+1' }, /valid ticker symbol/],
    [{ symbol: '' }, /valid ticker symbol/],
    [{ shares: 0 }, /Units bought must be a number greater than zero/],
    [{ shares: 'abc' }, /Units bought must be a number greater than zero/],
    [{ price: -5 }, /purchase price must be a number/],
    [{ fees: -1 }, /Fees must be a number/],
    [{ date: '2026-02-30' }, /valid purchase date/],
    [{ date: '2999-01-01' }, /cannot be in the future/],
  ];
  for (const [overrides, message] of cases) {
    const result = rt.callFromClient('addStock', { ...base, ...overrides });
    assert.equal(result.success, false, JSON.stringify(overrides));
    assert.match(result.error, message);
  }
  assert.deepEqual([rt.values('Portfolio').length, rt.values('Transactions').length, rt.values('Cost Basis Lots').length], before);

  const blank = createAddonRuntime(SRC);
  assert.match(blank.callFromClient('addStock', base).error, /Portfolio sheet was not found. Run Setup Portfolio first/);
});

test('crypto is priced as a currency pair against the document currency, from a formula that reads the symbol cell', () => {
  const rt = setUp();
  const result = rt.callFromClient('addStock', { symbol: 'btc', shares: 0.5, price: 30000000, fees: 0, date: '2026-03-01' });
  assert.equal(result.success, true, result.error);
  assert.equal(result.assetType, 'crypto');
  assert.match(result.message, /Added 0\.5 units of BTC/);
  const row = rt.values('Portfolio').findIndex(r => r[0] === 'BTC') + 1;
  const price = rt.formulas('Portfolio').find(f => f.row === row && f.col === 5).formula;
  assert.equal(price, `=IF(A${row}="NGN",1,GOOGLEFINANCE("CURRENCY:"&A${row}&"NGN"))`);
  assert.equal(rt.values('Portfolio')[row - 1][8], 'Crypto');

  // Switching the currency re-quotes the crypto row and leaves equity formulas and typed prices alone.
  rt.eval("SpreadsheetApp.getActive().getSheetByName('Portfolio').appendRow(['FUND', 'Typed price', 1, 5, 6, '', '', '', 'Funds', ''])");
  const switched = rt.callFromClient('setDocumentCurrency', 'USD');
  assert.equal(switched.success, true, switched.error);
  assert.equal(switched.cryptoRepriced, 1);
  const formulas = rt.formulas('Portfolio');
  assert.equal(formulas.find(f => f.row === row && f.col === 5).formula, `=IF(A${row}="USD",1,GOOGLEFINANCE("CURRENCY:"&A${row}&"USD"))`);
  assert.equal(formulas.find(f => f.row === 2 && f.col === 5).formula, '=GOOGLEFINANCE(A2,"price")');
  const fundRow = rt.values('Portfolio').findIndex(r => r[0] === 'FUND') + 1;
  assert.ok(!formulas.some(f => f.row === fundRow && f.col === 5), 'a price typed by hand is never replaced');
});

test('Set currency re-formats every money column, renames the headers, refuses unknown codes and keeps the amounts', () => {
  const rt = setUp();
  const before = rt.values('Portfolio').map(row => row.slice(2, 4));
  const result = rt.callFromClient('setDocumentCurrency', 'usd');
  assert.equal(result.success, true, result.error);
  assert.equal(result.currency.code, 'USD');
  assert.match(result.message, /\$1,234,567\.89.*re-formatted, not converted/);
  assert.equal(rt.values('Portfolio')[0][6], 'Gain/Loss (USD)');
  assert.equal(rt.values('Cost Basis Lots')[0][6], 'Cost Basis (USD)');
  assert.equal(rt.values('Realised Gains')[0][6], 'Proceeds (USD)');
  assert.equal(numberFormat(rt, 'Portfolio', 'D2'), '"$"#,##0.00');
  assert.equal(numberFormat(rt, 'Transactions', 'E2'), '"$"#,##0.00');
  assert.equal(numberFormat(rt, 'Cost Basis Lots', 'G3'), '"$"#,##0.00');
  assert.equal(numberFormat(rt, 'Analysis', 'B2'), '"$"#,##0.00');
  assert.deepEqual(rt.values('Portfolio').map(row => row.slice(2, 4)), before);
  assert.equal(rt.callFromClient('getCurrencyState').selected.code, 'USD');
  assert.equal(rt.callFromClient('getPortfolioSummary').currency.code, 'USD');

  const refused = rt.callFromClient('setDocumentCurrency', 'XYZ');
  assert.equal(refused.success, false);
  assert.match(refused.error, /Unknown currency/);
  assert.equal(rt.callFromClient('getCurrencyState').selected.code, 'USD', 'an unknown code changes nothing (it used to fall back to NGN silently)');

  // The menu picker
  const menu = createAddonRuntime(SRC, { timeZone: TIME_ZONE, uiResponses: { promptText: 'eur' } });
  menu.call('setupPortfolioSheets');
  menu.call('chooseCurrencyFromMenu');
  assert.equal(menu.state.alerts.at(-1).title, 'Currency set');
  assert.equal(menu.values('Portfolio')[0][6], 'Gain/Loss (EUR)');
});

test('summary and holdings use numeric prices only: unpriced and invalid holdings are reported, not counted, and the gain is on priced cost', () => {
  const rt = pricedPortfolio(PRICED);
  const summary = rt.callFromClient('getPortfolioSummary').summary;
  assert.deepEqual(
    [summary.totalValue, summary.totalGainLoss, summary.totalReturn, summary.holdings],
    [6235, 421, 7.24, 5],
    'value 3600 + 1680 + 955; cost 3210 + 1604 + 1000; GOOGL (no price) and TYPO (bad shares) excluded from the gain'
  );
  assert.equal(summary.totalCost, 3210 + 1604 + 1000 + 603, 'the total cost still includes the holding without a price');
  assert.deepEqual(summary.unpriced, ['GOOGL']);
  assert.deepEqual(summary.invalid, ['TYPO']);

  rt.setValues('Portfolio', [...rt.values('Portfolio').slice(0, 2).map((row, i) => (i === 1 ? [...row.slice(0, 9), new Date()] : row))]);
  const holdings = rt.callFromClient('getPortfolioHoldings');
  assert.ok(holdings, 'plain JSON even with a Last Updated date');
  assert.deepEqual(
    [holdings.holdings[0].marketValue, holdings.holdings[0].gainLoss, holdings.holdings[0].gainLossPercent],
    [3600, 390, 12.15]
  );
  assert.match(holdings.holdings[0].lastUpdated, /^[A-Z][a-z]{2} \d{1,2}, \d{4} \d{2}:\d{2}$/);
  assert.equal(holdings.currency.code, 'NGN');
});

test('a holding that was sold completely is not listed or counted, and the gain column is found whatever the currency header says', () => {
  const rt = pricedPortfolio([
    ['AAPL', 'Apple', 0, 100, 180, 0, '', '', 'Technology', ''],
    ['MSFT', 'Microsoft', 8, 200.5, 210, 1680, 76, 0.0474, 'Technology', ''],
  ]);
  assert.deepEqual(rt.callFromClient('getPortfolioHoldings').holdings.map(h => h.symbol), ['MSFT']);
  assert.equal(rt.callFromClient('getPortfolioSummary').summary.holdings, 1);
  assert.deepEqual(rt.callFromClient('getSectorAllocation').allocation, [{ sector: 'Technology', value: 1680, percentage: 100 }]);
});

test('sector allocation adds up market values per sector, largest first, and names the holdings it left out', () => {
  const rt = pricedPortfolio(PRICED);
  const result = rt.callFromClient('getSectorAllocation');
  assert.deepEqual(result.allocation, [
    { sector: 'Technology', value: 5280, percentage: 84.68 },
    { sector: 'Energy', value: 955, percentage: 15.32 },
  ]);
  assert.equal(result.totalValue, 6235);
  assert.deepEqual(result.unresolvedPrices, ['GOOGL'], 'the row with unreadable shares is reported on the dashboard instead');
});

test('dividends: newest first with readable dates, totals from per share x shares when empty, last 12 months', () => {
  const rt = setUp();
  const today = new Date();
  rt.setValues('Dividends', [
    ...rt.values('Dividends'),
    [new Date(Date.UTC(2020, 5, 15, 16)), 'msft', 0.5, 8, '', '', 'old'],
    [today, 'XOM', 0.91, 10, 9.1, '', ''],
    ['', '', '', '', '', '', ''],
    [today, 'BAD', 'n/a', '', '', '', ''],
  ]);
  const result = rt.callFromClient('getDividendIncome');
  assert.ok(result, 'plain JSON (dates converted to text)');
  assert.equal(result.count, 4);
  assert.equal(result.totalIncome, 2.5 + 4 + 9.1);
  assert.equal(result.last12Months, 2.5 + 9.1);
  assert.equal(result.dividends.at(-1).symbol, 'MSFT');
  assert.equal(result.dividends.at(-1).dateText, 'Jun 15, 2020');
  assert.equal(result.dividends.at(-1).total, 4);
  assert.equal(result.dividends.find(d => d.symbol === 'BAD').total, null);
});

test('Update Prices fills missing formulas without replacing typed prices, stamps Last Updated and lists symbols without a price', () => {
  const rt = pricedPortfolio([
    ['AAPL', 'Apple', 20, 160.5, 180, 3600, 390, 0.1215, 'Technology', ''],
    ['FUND', 'My fund', 10, 9, 9.5, '', '', '', 'Funds', ''],
    ['NEW', 'Typed by hand', 1, 50, '', '', '', '', 'Unknown', ''],
    ['', '', '', '', '', '', '', '', '', 'keep'],
  ]);
  const result = rt.callFromClient('refreshPrices');
  assert.equal(result.success, true, result.error);
  assert.equal(result.checked, 3);
  assert.deepEqual(result.unavailable, ['NEW'], 'the mock does not evaluate GOOGLEFINANCE, so the new formula has no price');
  const formulas = rt.formulas('Portfolio');
  assert.ok(formulas.some(f => f.row === 4 && f.formula === '=GOOGLEFINANCE(A4,"price")'), 'the empty price got its formula');
  assert.ok(!formulas.some(f => f.row === 3 && f.col === 5), 'a typed price (9.5) is never replaced');
  assert.ok(formulas.some(f => f.row === 3 && f.formula === '=IFERROR(C3*E3,"")'));
  const values = rt.values('Portfolio');
  assert.equal(values[2][4], 9.5);
  assert.ok([1, 2, 3].every(i => isDate(values[i][9])));
  assert.equal(values[4][9], 'keep', 'rows without a symbol are not stamped');

  rt.call('updateStockPrices');
  assert.match(rt.state.alerts.at(-1).prompt, /Checked 3 holding\(s\).*No price for: NEW/);
  const empty = pricedPortfolio([]);
  assert.equal(empty.callFromClient('refreshPrices').message, 'No stocks to update.');
});

test('before setup the dashboard explains what to do and nothing is created', () => {
  const rt = createAddonRuntime(SRC, { timeZone: TIME_ZONE });
  assert.deepEqual(rt.callFromClient('getMissingSheets'), ['Portfolio', 'Transactions', 'Dividends', 'Analysis', 'Cost Basis Lots', 'Realised Gains']);
  for (const name of ['getPortfolioSummary', 'getPortfolioHoldings', 'getSectorAllocation', 'getDividendIncome']) {
    const result = rt.callFromClient(name);
    assert.equal(result.success, false, name);
    assert.match(result.error, /Run Setup Portfolio first/);
  }
  assert.match(rt.callFromClient('refreshPrices').error, /Run Setup Portfolio first/);
  assert.equal(rt.callFromClient('getCostBasisLots').lotsPresent, false);
  assert.match(rt.callFromClient('getGainSummary').message, /Run Setup Portfolio/);
  assert.deepEqual(rt.sheetNames(), ['Sheet1']);
});

const lotRow = (id, symbol, date, shares, price, fees, remaining = shares, notes = '') =>
  [id, symbol, date, shares, price, fees, shares * price + fees, remaining, remaining > 0 ? 'Open' : 'Closed', notes];

test('a sale is costed against the lots chosen by FIFO, LIFO or HIFO, with the sale fee split across them', () => {
  const lots = [
    lotRow('LOT-0001', 'ABC', ny(2026, 1, 10), 10, 10, 0),   // unit cost 10
    lotRow('LOT-0002', 'ABC', ny(2026, 2, 10), 10, 30, 10),  // unit cost 31
    lotRow('LOT-0003', 'ABC', ny(2026, 3, 10), 10, 20, 0),   // unit cost 20
  ];
  const holdings = [['ABC', 'Abc Ltd', 30, 20.3333, 40, 1200, 590, 0.97, 'Industrials', '']];
  const sell = (method, shares = 15) => {
    const rt = withLots(lots, holdings);
    return { rt, result: rt.callFromClient('sellShares', { symbol: 'abc', shares, price: 40, fees: 3, method, date: '2026-04-01' }) };
  };

  const fifo = sell('FIFO');
  assert.equal(fifo.result.success, true, fifo.result.error);
  assert.deepEqual(fifo.result.lotsUsed.map(l => [l.lotId, l.shares, l.unitCost]), [['LOT-0001', 10, 10], ['LOT-0002', 5, 31]]);
  assert.equal(fifo.result.proceeds, 15 * 40 - 3);
  assert.equal(fifo.result.costOfSharesSold, 10 * 10 + 5 * 31);
  assert.equal(fifo.result.realisedGain, 597 - 255);
  assert.equal(fifo.result.lotsUsed[0].holdingDays, 81, 'calendar days between 10 January and 1 April');

  const lifo = sell('LIFO');
  assert.deepEqual(lifo.result.lotsUsed.map(l => [l.lotId, l.shares]), [['LOT-0003', 10], ['LOT-0002', 5]]);
  const hifo = sell('HIFO');
  assert.deepEqual(hifo.result.lotsUsed.map(l => [l.lotId, l.shares]), [['LOT-0002', 10], ['LOT-0003', 5]]);

  const rt = fifo.rt;
  assert.deepEqual(rt.values('Cost Basis Lots').slice(1).map(row => [row[0], row[7], row[8]]), [['LOT-0001', 0, 'Closed'], ['LOT-0002', 5, 'Open'], ['LOT-0003', 10, 'Open']]);
  const realised = rt.values('Realised Gains');
  assert.equal(realised.length, 3, 'one row per lot used');
  assert.deepEqual([realised[1][1], realised[1][2], realised[1][4], realised[1][5]], ['ABC', 'LOT-0001', 10, 40]);
  assert.equal(dayKey(realised[1][0]), '2026-04-01');
  assert.equal(Math.round(realised[1][8] * 100) / 100, 400 - 2 - 100, 'gain = proceeds less its share of the fee less cost');
  const sale = rt.values('Transactions').at(-1);
  assert.deepEqual(sale.slice(1), ['SELL', 'ABC', 15, 40, 600, 3, 'FIFO lot selection']);
  const row = rt.values('Portfolio')[1];
  assert.equal(row[2], 15);
  assert.equal(row[3], (5 * 31 + 10 * 20) / 15, 'the average cost follows the lots that are left');
  assert.equal(fifo.result.remainingShares, 15);
});

test('a sale that cannot be costed changes nothing', () => {
  const lots = [lotRow('LOT-0001', 'ABC', ny(2026, 3, 10), 10, 10, 0), lotRow('LOT-0002', 'XYZ', ny(2026, 1, 10), 5, 10, 0, 0)];
  const rt = withLots(lots, [['ABC', 'Abc', 10, 10, 12, 120, 20, 0.2, 'Industrials', ''], ['XYZ', 'Xyz', 0, 10, 12, 0, '', '', 'Industrials', '']]);
  const snapshot = () => JSON.stringify(['Portfolio', 'Cost Basis Lots', 'Realised Gains', 'Transactions'].map(name => rt.values(name)));
  const before = snapshot();
  const cases = [
    [{ symbol: 'ABC', shares: 11, price: 12 }, /hold 10 units of ABC, which is less than the 11/],
    [{ symbol: 'XYZ', shares: 1, price: 12 }, /No open lots recorded for XYZ/],
    [{ symbol: 'NOPE', shares: 1, price: 12 }, /No open lots recorded for NOPE/],
    [{ symbol: 'ABC', shares: 1, price: 12, date: '2026-03-01' }, /No open lots recorded for ABC bought on or before 2026-03-01/],
    [{ symbol: 'ABC', shares: 0, price: 12 }, /Units sold must be greater than zero/],
    [{ symbol: 'ABC', shares: 1, price: -1 }, /Sale price must be zero or more/],
    [{ symbol: 'ABC', shares: 1, price: 12, fees: -1 }, /Sale fees must be zero or more/],
    [{ symbol: 'ABC', shares: 1, price: 12, method: 'RANDOM' }, /Lot selection must be one of FIFO, LIFO, HIFO/],
    [{ symbol: 'ABC', shares: 1, price: 12, date: '2999-01-01' }, /cannot be in the future/],
    [{ symbol: 'ABC', shares: 1, price: 12, date: '2026-13-01' }, /Sale date could not be read/],
    [{ symbol: '', shares: 1, price: 12 }, /A symbol is required/],
  ];
  for (const [input, message] of cases) {
    const result = rt.callFromClient('sellShares', input);
    assert.equal(result.success, false, JSON.stringify(input));
    assert.match(result.error, message);
  }
  assert.equal(snapshot(), before);
  assert.match(createAddonRuntime(SRC).callFromClient('sellShares', { symbol: 'A', shares: 1, price: 1 }).error, /nothing to sell from/);
});

test('a sale is refused when the lots hold more shares than the Portfolio sheet says, and nothing is written for it', () => {
  const rt = withLots([lotRow('LOT-0001', 'ABC', ny(2026, 1, 10), 15, 10, 0)], [['ABC', 'Abc', 10, 10, 12, 120, 20, 0.2, 'Industrials', '']]);
  const result = rt.callFromClient('sellShares', { symbol: 'ABC', shares: 1, price: 12 });
  assert.equal(result.success, false);
  assert.match(result.error, /holds 15 open units of ABC but the Portfolio sheet shows 10/);
  assert.equal(rt.values('Realised Gains').length, 1);
  assert.equal(rt.values('Cost Basis Lots')[1][7], 15);
});

test('Build lots from transactions creates a lot per BUY row once, reports SELL rows it does not apply and skips what already has a lot', () => {
  const rt = pricedPortfolio([['AAPL', 'Apple', 15, 100, 120, 1800, 300, 0.2, 'Technology', '']]);
  rt.setValues('Transactions', [
    TRANSACTION_HEADERS,
    [ny(2026, 1, 5), 'BUY', 'aapl', 10, 90, 900, 5, 'first'],
    [ny(2026, 2, 5), 'BUY', 'AAPL', 5, 120, 600, 0, ''],
    [ny(2026, 3, 5), 'SELL', 'AAPL', 2, 130, 260, 0, ''],
    [ny(2026, 3, 7), 'BUY', 'BAD', 0, 5, 0, 0, ''],
    [ny(2026, 3, 8), 'DIV', 'AAPL', '', '', '', '', ''],
  ]);
  const first = rt.callFromClient('importLotsFromTransactions');
  assert.equal(first.success, true, first.error);
  assert.deepEqual([first.created, first.skipped, first.sellRows], [2, 0, 1]);
  assert.match(first.message, /2 lots created from BUY transactions\. 1 SELL row in Transactions was not applied to the lots/);
  const lots = rt.values('Cost Basis Lots');
  assert.deepEqual(lots.slice(1).map(row => [row[0], row[1], row[3], row[4], row[5], row[6], row[7], row[9]]), [
    ['LOT-0001', 'AAPL', 10, 90, 5, 905, 10, 'Built from transaction row'],
    ['LOT-0002', 'AAPL', 5, 120, 0, 600, 5, 'Built from transaction row'],
  ]);
  assert.equal(dayKey(lots[1][2]), '2026-01-05');

  const again = rt.callFromClient('importLotsFromTransactions');
  assert.deepEqual([again.created, again.skipped], [0, 2]);
  assert.match(again.message, /Every BUY transaction already has a lot/);
  assert.equal(rt.values('Cost Basis Lots').length, 3);

  rt.call('importLotsFromTransactionsFromMenu');
  assert.equal(rt.state.alerts.at(-1).title, 'Lots built from transactions');
  assert.match(createAddonRuntime(SRC).callFromClient('importLotsFromTransactions').error, /No "Transactions" sheet/);
});

test('the Lots tab and the gain summary send plain data: dates as text, realised and unrealised gain, yield on cost, unpriced symbols named', () => {
  const rt = withLots(
    [
      lotRow('LOT-0001', 'ABC', ny(2026, 1, 10), 10, 10, 0, 4),
      lotRow('LOT-0002', 'ABC', ny(2026, 2, 10), 10, 20, 0),
      lotRow('LOT-0003', 'NOPRICE', '', 3, 5, 0, 3, 'Opening balance from the Portfolio sheet'),
    ],
    [['ABC', 'Abc', 14, 16.5, 30, 420, 189, 0.8, 'Industrials', ''], ['NOPRICE', 'No price', 3, 5, '#N/A', '', '', '', 'Unknown', '']]
  );
  rt.setValues('Realised Gains', [...rt.values('Realised Gains'), [ny(2026, 3, 1), 'ABC', 'LOT-0001', ny(2026, 1, 10), 6, 25, 150, 60, 90, 50]]);
  rt.setValues('Dividends', [DIVIDEND_HEADERS, [ny(2026, 3, 15), 'ABC', 0.5, 14, '', '', '']]);

  const lots = rt.callFromClient('getCostBasisLots');
  assert.ok(lots, 'plain JSON');
  assert.deepEqual(rt.state.clientProblems, []);
  const abc = lots.symbols.find(s => s.symbol === 'ABC');
  assert.deepEqual([abc.lotCount, abc.openShares, abc.openCost, abc.averageUnitCost], [2, 14, 4 * 10 + 10 * 20, 240 / 14]);
  assert.deepEqual(abc.lots.map(l => [l.id, l.date, l.remaining, l.status]), [['LOT-0001', '2026-01-10', 4, 'Open'], ['LOT-0002', '2026-02-10', 10, 'Open']]);
  assert.equal(lots.symbols.find(s => s.symbol === 'NOPRICE').lots[0].date, '');

  const gains = rt.callFromClient('getGainSummary');
  assert.equal(gains.success, true, gains.error);
  assert.equal(gains.realisedGain, 90);
  assert.equal(gains.unrealisedGain, 14 * 30 - 240, 'only the priced holding counts');
  const entry = gains.symbols.find(s => s.symbol === 'ABC');
  assert.deepEqual([entry.realisedGain, entry.unrealisedGain, entry.dividends, entry.yieldOnCost], [90, 180, 7, (7 / 240) * 100]);
  assert.equal(gains.symbols.find(s => s.symbol === 'NOPRICE').unrealisedGain, null);
  assert.deepEqual(gains.unresolvedPrices, ['NOPRICE']);
  assert.match(gains.priceNote, /No usable price for NOPRICE/);
});

test('lot IDs never repeat, also past LOT-9999', () => {
  const rt = setUp();
  rt.eval("PropertiesService.getDocumentProperties().setProperty('PORTFOLIIFY_LOT_SEQ', '9998')");
  rt.callFromClient('addStock', { symbol: 'AAA', shares: 1, price: 1, date: '2026-03-01' });
  rt.callFromClient('addStock', { symbol: 'BBB', shares: 1, price: 1, date: '2026-03-01' });
  rt.callFromClient('addStock', { symbol: 'CCC', shares: 1, price: 1, date: '2026-03-01' });
  const ids = rt.values('Cost Basis Lots').slice(1).map(row => row[0]);
  assert.deepEqual(ids.slice(-3), ['LOT-9999', 'LOT-10000', 'LOT-10001']);
  assert.equal(new Set(ids).size, ids.length);
});

test('menu: Add Stock opens the sidebar on the Add Stock tab and Help explains how to use the add-on', () => {
  const rt = createAddonRuntime(SRC);
  rt.open('NONE');
  assert.deepEqual(rt.menuItems().map(item => item.functionName), [
    'openSidebar', 'setupPortfolio', 'addStockDialog', 'updateStockPrices', 'chooseCurrencyFromMenu', 'importLotsFromTransactionsFromMenu', 'showHelp',
  ]);
  assert.equal(rt.callFromClient('getTodayKey'), dayKey(new Date()), 'the date pickers start at today in the spreadsheet time zone');
  rt.call('addStockDialog');
  assert.equal(rt.lastUi().type, 'sidebar');
  assert.match(rt.lastUi().html, /data-initial-tab="add-stock"/);
  rt.call('openSidebar');
  assert.match(rt.lastUi().html, /data-initial-tab="dashboard"/);
  rt.call('showHelp');
  assert.equal(rt.lastUi().type, 'modal');
  assert.equal(rt.lastUi().title, 'Portfoliify Help');
  assert.match(rt.lastUi().html, /Setup Portfolio[\s\S]*Add Stock[\s\S]*Record sale[\s\S]*Update Prices/);
  assert.doesNotMatch(rt.lastUi().html, /\\n|real-time/i, 'no literal \\n and no promise of real-time prices');
});
