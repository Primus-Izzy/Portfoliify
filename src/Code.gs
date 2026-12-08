/**
 * Portfoliify - Stock portfolio tracking and analysis
 * Author: Isreal Oyarinde
 */

const PORTFOLIO_SHEET = 'Portfolio';
const TRANSACTIONS_SHEET = 'Transactions';
const DIVIDENDS_SHEET = 'Dividends';
const ANALYSIS_SHEET = 'Analysis';
const LOTS_SHEET = 'Cost Basis Lots';
const REALISED_SHEET = 'Realised Gains';

// Lot columns (1-based), used by every batched read and write below.
const LOT_COL = {
  ID: 1, SYMBOL: 2, DATE: 3, SHARES: 4, PRICE: 5, FEES: 6,
  COST: 7, REMAINING: 8, STATUS: 9, NOTES: 10
};

const TRANSACTION_HEADERS = ['Date', 'Type', 'Symbol', 'Shares', 'Price', 'Total Value', 'Fees', 'Notes'];
const DIVIDEND_HEADERS = ['Date', 'Symbol', 'Dividend Per Share', 'Shares Owned', 'Total Dividend', 'Yield %', 'Notes'];
const REQUIRED_PORTFOLIO_COLUMNS = ['Symbol', 'Shares', 'Avg Cost Basis', 'Current Price'];
const SELL_METHODS = ['FIFO', 'LIFO', 'HIFO'];
const SHEET_NOTE_PRICES = 'Prices come from Google Finance (GOOGLEFINANCE) and can be delayed by up to 20 minutes.';
const EPSILON = 1e-9;

/** Ticker symbols as GOOGLEFINANCE accepts them: AAPL, BRK.B, NASDAQ:GOOG, TYO:7203, BTC. */
const SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9.:-]{0,19}$/;
/** The Total Invested formula of version 1.0, which Google Sheets cannot calculate. */
const OLD_TOTAL_INVESTED_FORMULA = '=SUM(Portfolio!C:C*Portfolio!D:D)';
const RECENT_DIVIDEND_LIMIT = 50;

/**
 * Creates menu when add-on is installed
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Creates the add-on menu. It only adds menu items, so it also works in AuthMode.NONE.
 */
function onOpen(e) {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem('Open Portfolio Dashboard', 'openSidebar')
    .addSeparator()
    .addItem('Setup Portfolio', 'setupPortfolio')
    .addItem('Add Stock', 'addStockDialog')
    .addItem('Update Prices', 'updateStockPrices')
    .addSeparator()
    .addItem('Set currency', 'chooseCurrencyFromMenu')
    .addItem('Build lots from transactions', 'importLotsFromTransactionsFromMenu')
    .addItem('Help', 'showHelp')
    .addToUi();
}

/**
 * Opens the Portfoliify sidebar
 */
function openSidebar() {
  showSidebar_('dashboard');
}

/**
 * Menu: Add Stock opens the sidebar on the Add Stock tab.
 */
function addStockDialog() {
  showSidebar_('add-stock');
}

function showSidebar_(initialTab) {
  const template = HtmlService.createTemplateFromFile('sidebar');
  template.initialTab = initialTab;
  SpreadsheetApp.getUi().showSidebar(template.evaluate().setTitle('Portfoliify'));
}

/**
 * Shows the help dialog
 */
function showHelp() {
  const html = HtmlService.createTemplateFromFile('help').evaluate().setWidth(480).setHeight(600);
  SpreadsheetApp.getUi().showModalDialog(html, 'Portfoliify Help');
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

/**
 * Menu: creates the portfolio sheets that are missing and reports what was done. Existing sheets and
 * the data in them are never changed or erased; to start over, delete a sheet and run Setup again.
 */
function setupPortfolio() {
  const ui = SpreadsheetApp.getUi();
  const result = setupPortfolioSheets();
  ui.alert(result.success ? 'Setup Complete' : 'Setup failed', result.success ? result.message : result.error, ui.ButtonSet.OK);
  return result;
}

/** Sidebar: same as Setup Portfolio, without the alert. */
function setupPortfolioSheets() {
  try {
    return withDocumentLock_(() => {
      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const timeZone = spreadsheet.getSpreadsheetTimeZone();
      const currency = getSelectedCurrency();
      const portfolioNote = setupPortfolioSheet(spreadsheet);
      const withExamples = /^Created/.test(portfolioNote);
      const notes = [
        portfolioNote,
        setupTransactionsSheet(spreadsheet, timeZone),
        setupDividendsSheet(spreadsheet, timeZone),
        setupLotsSheet(spreadsheet, withExamples, timeZone),
        setupRealisedGainsSheet(spreadsheet),
        setupAnalysisSheet(spreadsheet)
      ];
      return {
        success: true,
        currency: currency,
        message: notes.join(' ') + ' Amounts are shown in ' + currency.name + ' (' + currency.code + '). ' +
          'Every purchase is recorded as its own lot, so a symbol bought three times keeps three cost bases and a sale is costed against the lots actually sold.'
      };
    });
  } catch (error) {
    console.error('Setup failed:', error);
    return { success: false, error: 'Could not set up the portfolio: ' + errorMessage_(error) };
  }
}

/** Returns the sheet when it must be created (missing or empty), or null when it already has data. */
function newSheet_(spreadsheet, name, headers, color) {
  let sheet = spreadsheet.getSheetByName(name);
  if (sheet && sheet.getLastRow() > 0) return null;
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground(color).setFontColor('#ffffff');
  sheet.setFrozenRows(1);
  return sheet;
}

function portfolioHeaders_(currency) {
  return [
    'Symbol', 'Company Name', 'Shares', 'Avg Cost Basis', 'Current Price',
    'Market Value', 'Gain/Loss (' + currency.code + ')', 'Gain/Loss %', 'Sector', 'Last Updated'
  ];
}

/**
 * Sets up the portfolio holdings sheet
 */
function setupPortfolioSheet(spreadsheet) {
  const currency = getSelectedCurrency();
  const sheet = newSheet_(spreadsheet, PORTFOLIO_SHEET, portfolioHeaders_(currency), '#4285f4');
  if (!sheet) return 'Kept your existing Portfolio sheet.';
  const now = new Date();
  // Example holdings; the average cost includes the fees of the example purchases.
  const examples = [
    ['AAPL', 'Apple Inc. (example)', 10, 150.5, 'Technology'],
    ['GOOGL', 'Alphabet Inc. (example)', 5, 120.6, 'Communication Services'],
    ['MSFT', 'Microsoft Corporation (example)', 8, 200.5, 'Technology']
  ];
  const rows = examples.map((example, i) => holdingRow_(i + 2, example[0], example[1], example[2], example[3], example[4], now, currency));
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  formatPortfolioSheet_(sheet, currency);
  sheet.autoResizeColumns(1, rows[0].length);
  return 'Created the Portfolio sheet with ' + rows.length + ' example holdings (marked "example"; delete them when you add your own).';
}

/** The GOOGLEFINANCE formula that prices a holding. It reads the symbol from column A, so editing the symbol updates the price. */
function priceFormula_(rowNumber, assetType, currency) {
  if (assetType === 'crypto') {
    return '=IF(A' + rowNumber + '="' + currency.code + '",1,GOOGLEFINANCE("CURRENCY:"&A' + rowNumber + '&"' + currency.code + '"))';
  }
  return '=GOOGLEFINANCE(A' + rowNumber + ',"price")';
}

/**
 * One Portfolio row. The price comes from GOOGLEFINANCE using the symbol in column A; the other
 * formulas stay empty while no price is available instead of showing #N/A.
 */
function holdingRow_(row, symbol, companyName, shares, avgCost, sector, updated, currency, assetType) {
  return [
    textCell_(symbol),
    companyName ? textCell_(companyName) : '=IFERROR(GOOGLEFINANCE(A' + row + ',"name"),A' + row + ')',
    shares,
    avgCost,
    priceFormula_(row, assetType, currency || getSelectedCurrency()),
    '=IFERROR(C' + row + '*E' + row + ',"")',
    '=IF(F' + row + '="","",F' + row + '-C' + row + '*D' + row + ')',
    '=IF(OR(F' + row + '="",C' + row + '*D' + row + '=0),"",(F' + row + '-C' + row + '*D' + row + ')/(C' + row + '*D' + row + '))',
    textCell_(sector || (assetType === 'crypto' ? 'Crypto' : 'Unknown')),
    updated
  ];
}

function formatPortfolioSheet_(sheet, currency) {
  const rows = sheet.getMaxRows() - 1;
  sheet.getRange(1, 5).setNote(SHEET_NOTE_PRICES);
  sheet.getRange(1, 4).setNote('Average price paid per unit, including transaction fees.');
  sheet.getRange(2, 4, rows, 4).setNumberFormat(currencyNumberFormat(currency)); // Avg Cost, Price, Market Value, Gain/Loss
  sheet.getRange(2, 8, rows, 1).setNumberFormat('0.00%'); // Gain/Loss %
  sheet.getRange(2, 10, rows, 1).setNumberFormat('yyyy-mm-dd hh:mm');
}

/**
 * Sets up the transactions tracking sheet
 */
function setupTransactionsSheet(spreadsheet, timeZone) {
  const sheet = newSheet_(spreadsheet, TRANSACTIONS_SHEET, TRANSACTION_HEADERS, '#34a853');
  if (!sheet) return 'Kept your existing Transactions sheet.';
  const examples = [
    [exampleDate_(timeZone, 90), 'BUY', 'AAPL', 10, 150, 1500, 5, 'Example - initial purchase'],
    [exampleDate_(timeZone, 60), 'BUY', 'GOOGL', 5, 120, 600, 3, 'Example - tech diversification'],
    [exampleDate_(timeZone, 30), 'BUY', 'MSFT', 8, 200, 1600, 4, 'Example - growth investment']
  ];
  sheet.getRange(2, 1, examples.length, TRANSACTION_HEADERS.length).setValues(examples);
  const rows = sheet.getMaxRows() - 1;
  sheet.getRange(2, 1, rows, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, 5, rows, 3).setNumberFormat(currencyNumberFormat(getSelectedCurrency())); // Price, Total Value, Fees
  sheet.autoResizeColumns(1, TRANSACTION_HEADERS.length);
  return 'Created the Transactions sheet with ' + examples.length + ' example purchases.';
}

/** Midnight, in the spreadsheet's time zone, `daysAgo` days before today. */
function exampleDate_(timeZone, daysAgo) {
  return Utilities.parseDate(addDaysToKey_(todayKey_(timeZone), -daysAgo), timeZone, 'yyyy-MM-dd');
}

function lotHeaders_(currency) {
  return [
    'Lot ID', 'Symbol', 'Purchase Date', 'Shares', 'Price per Share', 'Fees',
    'Cost Basis (' + currency.code + ')', 'Remaining Shares', 'Status', 'Notes'
  ];
}

/**
 * Cost basis is tracked per lot, not per symbol: buying the same symbol three times
 * keeps three purchase dates and three prices, which is what a sale has
 * to be costed against. Example lots matching the example purchases are added only when the example
 * holdings were created in the same run.
 */
function setupLotsSheet(spreadsheet, withExamples, timeZone) {
  const currency = getSelectedCurrency();
  const sheet = newSheet_(spreadsheet, LOTS_SHEET, lotHeaders_(currency), '#673ab7');
  if (!sheet) return 'Kept your existing Cost Basis Lots sheet.';
  const rows = sheet.getMaxRows() - 1;
  sheet.getRange(2, LOT_COL.DATE, rows, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, LOT_COL.PRICE, rows, 3).setNumberFormat(currencyNumberFormat(currency)); // Price, Fees, Cost Basis
  sheet.getRange(1, LOT_COL.REMAINING).setNote('Shares not sold yet. A sale lowers this (and closes the lot at 0).');
  sheet.autoResizeColumns(1, lotHeaders_(currency).length);
  if (!withExamples) return 'Created the Cost Basis Lots sheet.';
  const examples = [
    ['AAPL', exampleDate_(timeZone, 90), 10, 150, 5],
    ['GOOGL', exampleDate_(timeZone, 60), 5, 120, 3],
    ['MSFT', exampleDate_(timeZone, 30), 8, 200, 4]
  ];
  const lotRows = examples.map(example => [
    nextLotId_(), example[0], example[1], example[2], example[3], example[4],
    example[2] * example[3] + example[4], example[2], 'Open', 'Example'
  ]);
  sheet.getRange(2, 1, lotRows.length, lotRows[0].length).setValues(lotRows);
  return 'Created the Cost Basis Lots sheet with ' + lotRows.length + ' example lots.';
}

function realisedHeaders_(currency) {
  return [
    'Sale Date', 'Symbol', 'Lot ID', 'Lot Purchase Date', 'Shares Sold', 'Sale Price',
    'Proceeds (' + currency.code + ')', 'Cost of Shares Sold (' + currency.code + ')',
    'Realised Gain (' + currency.code + ')', 'Holding Days'
  ];
}

/**
 * Realised gains, one row per lot consumed by a sale, so the figure can always
 * be traced back to the lots it came from.
 */
function setupRealisedGainsSheet(spreadsheet) {
  const currency = getSelectedCurrency();
  const sheet = newSheet_(spreadsheet, REALISED_SHEET, realisedHeaders_(currency), '#0f9d58');
  if (!sheet) return 'Kept your existing Realised Gains sheet.';
  const rows = sheet.getMaxRows() - 1;
  sheet.getRange(2, 1, rows, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, 4, rows, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, 6, rows, 4).setNumberFormat(currencyNumberFormat(currency));
  sheet.autoResizeColumns(1, realisedHeaders_(currency).length);
  return 'Created the Realised Gains sheet.';
}

/**
 * Sets up the dividends tracking sheet
 */
function setupDividendsSheet(spreadsheet, timeZone) {
  const sheet = newSheet_(spreadsheet, DIVIDENDS_SHEET, DIVIDEND_HEADERS, '#ff9800');
  if (!sheet) return 'Kept your existing Dividends sheet.';
  const format = currencyNumberFormat(getSelectedCurrency());
  sheet.getRange(2, 1, 1, DIVIDEND_HEADERS.length).setValues([[exampleDate_(timeZone, 15), 'AAPL', 0.25, 10, 2.5, '', 'Example - replace with your own dividends']]);
  sheet.getRange(1, 5).setNote('Total received. Leave empty to use Dividend Per Share x Shares Owned.');
  const rows = sheet.getMaxRows() - 1;
  sheet.getRange(2, 1, rows, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, 3, rows, 1).setNumberFormat(format);
  sheet.getRange(2, 5, rows, 1).setNumberFormat(format);
  sheet.getRange(2, 6, rows, 1).setNumberFormat('0.00%');
  sheet.autoResizeColumns(1, DIVIDEND_HEADERS.length);
  return 'Created the Dividends sheet with an example dividend.';
}

// Note: cost basis must use SUMPRODUCT, because SUM() of an array product gives #VALUE!. Ranges start
// at row 2 so the text headers are never multiplied, and rows without a price stay empty so the sums work.
const ANALYSIS_SUMMARY = [
  ['Total Portfolio Value:', '=SUM(Portfolio!F2:F)'],
  ['Total Invested:', '=SUMPRODUCT(Portfolio!C2:C,Portfolio!D2:D)'],
  ['Total Gain/Loss:', '=B2-B3'],
  ['Total Return %:', '=IF(B3=0,0,B4/B3)'],
  ['Total Dividend Income:', '=SUMPRODUCT(IF(ISNUMBER(Dividends!E2:E),Dividends!E2:E,IFERROR(Dividends!C2:C*Dividends!D2:D,0)))'],
  ['Number of Holdings:', '=COUNTIF(Portfolio!C2:C,">0")']
];
const ANALYSIS_SECTORS_FORMULA = '=IFERROR(QUERY(Portfolio!A2:I,"select I, sum(F) where A is not null and F is not null group by I order by sum(F) desc label sum(F) \'\'",0),"No priced holdings yet")';
const ANALYSIS_ALLOCATION_FORMULA = '=ARRAYFORMULA(IF(ISNUMBER(B11:B),B11:B/SUM(B11:B),""))';

/**
 * Sets up the analysis and metrics sheet (formulas that summarize the other sheets)
 */
function setupAnalysisSheet(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(ANALYSIS_SHEET);
  if (sheet && sheet.getLastRow() > 0) {
    if (sheet.getRange(3, 2).getFormula() !== OLD_TOTAL_INVESTED_FORMULA) return 'Kept your existing Analysis sheet.';
    writeAnalysisFormulas_(sheet);
    return 'Repaired the formulas of the Analysis sheet.';
  }
  if (!sheet) sheet = spreadsheet.insertSheet(ANALYSIS_SHEET);
  sheet.getRange(1, 1).setValue('Portfolio Summary').setFontWeight('bold').setFontSize(14);
  sheet.getRange(9, 1).setValue('Sector Allocation').setFontWeight('bold').setFontSize(14);
  sheet.getRange(10, 1, 1, 3).setValues([['Sector', 'Market Value', 'Allocation %']]).setFontWeight('bold');
  writeAnalysisFormulas_(sheet);
  sheet.autoResizeColumns(1, 3);
  return 'Created the Analysis sheet.';
}

function writeAnalysisFormulas_(sheet) {
  const format = currencyNumberFormat(getSelectedCurrency());
  sheet.getRange(2, 1, ANALYSIS_SUMMARY.length, 2).setValues(ANALYSIS_SUMMARY);
  sheet.getRange(2, 2, 5, 1).setNumberFormat(format);
  sheet.getRange(5, 2).setNumberFormat('0.00%');
  sheet.getRange(7, 2).setNumberFormat('0');
  sheet.getRange(11, 1).setFormula(ANALYSIS_SECTORS_FORMULA);
  sheet.getRange(11, 3).setFormula(ANALYSIS_ALLOCATION_FORMULA);
  sheet.getRange(11, 2, 40, 1).setNumberFormat(format);
  sheet.getRange(11, 3, 40, 1).setNumberFormat('0.0%');
}

// ---------------------------------------------------------------------------
// Dashboard data (plain values for the sidebar)
// ---------------------------------------------------------------------------

/** Today's date as 'yyyy-MM-dd' in the spreadsheet's time zone: the default of the date pickers (the browser's day can differ). */
function getTodayKey() {
  return todayKey_(SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone());
}

/** Which of the portfolio sheets do not exist yet. */
function getMissingSheets() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return [PORTFOLIO_SHEET, TRANSACTIONS_SHEET, DIVIDENDS_SHEET, ANALYSIS_SHEET, LOTS_SHEET, REALISED_SHEET]
    .filter(name => !spreadsheet.getSheetByName(name));
}

/**
 * Gets portfolio summary data. Holdings without a price (e.g. an unknown symbol) are left out of the
 * value, the cost and the gain, and listed in `unpriced`; holdings with invalid shares or cost are listed in `invalid`.
 */
function getPortfolioSummary() {
  try {
    const holdings = readHoldings_().filter(holding => holding.shares === null || holding.shares > 0);
    let totalValue = 0;
    let totalCost = 0;
    let pricedCost = 0;
    const unpriced = [];
    const invalid = [];
    holdings.forEach(holding => {
      if (holding.cost === null) {
        invalid.push(holding.symbol);
        return;
      }
      totalCost += holding.cost;
      if (holding.marketValue === null) {
        // GOOGLEFINANCE has not resolved this symbol. Treating it as 0 would silently understate
        // the portfolio, so report it instead.
        unpriced.push(holding.symbol);
        return;
      }
      totalValue += holding.marketValue;
      pricedCost += holding.cost;
    });
    const totalGainLoss = totalValue - pricedCost;
    return {
      success: true,
      currency: getSelectedCurrency(),
      summary: {
        totalValue: roundMoney_(totalValue),
        totalCost: roundMoney_(totalCost),
        totalGainLoss: roundMoney_(totalGainLoss),
        totalReturn: pricedCost > 0 ? roundPercent_(totalGainLoss / pricedCost * 100) : 0,
        holdings: holdings.length,
        unpriced: unpriced,
        invalid: invalid
      }
    };
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/**
 * Gets portfolio holdings as plain data (dates as text in the spreadsheet's time zone). Holdings that
 * were sold completely (0 shares) are not listed.
 */
function getPortfolioHoldings() {
  try {
    const holdings = readHoldings_().filter(holding => holding.shares === null || holding.shares > 0).map(holding => ({
      symbol: holding.symbol,
      companyName: holding.companyName,
      shares: holding.shares,
      avgCost: holding.avgCost,
      price: holding.price,
      marketValue: holding.marketValue === null ? null : roundMoney_(holding.marketValue),
      gainLoss: holding.gainLoss === null ? null : roundMoney_(holding.gainLoss),
      gainLossPercent: holding.gainLossPercent === null ? null : roundPercent_(holding.gainLossPercent),
      sector: holding.sector,
      lastUpdated: holding.lastUpdated
    }));
    return { success: true, currency: getSelectedCurrency(), holdings: holdings };
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/** Holdings from the Portfolio sheet with numbers parsed; price null when GOOGLEFINANCE has none. */
function readHoldings_() {
  const table = readTable_(PORTFOLIO_SHEET, REQUIRED_PORTFOLIO_COLUMNS);
  const timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const holdings = [];
  table.rows.forEach(row => {
    const value = key => (table.index[key] === undefined ? '' : row[table.index[key]]);
    const symbol = cellText_(value('symbol')).toUpperCase();
    if (!symbol) return;
    const shares = parseNumber_(value('shares'));
    const avgCost = parseNumber_(value('avgcostbasis'));
    const price = parseNumber_(value('currentprice'));
    const cost = shares !== null && avgCost !== null ? shares * avgCost : null;
    const marketValue = shares !== null && price !== null ? shares * price : null;
    holdings.push({
      symbol: symbol,
      companyName: cellText_(value('companyname')) || symbol,
      shares: shares,
      avgCost: avgCost,
      price: price,
      cost: cost,
      marketValue: cost === null ? null : marketValue,
      gainLoss: cost !== null && marketValue !== null ? marketValue - cost : null,
      gainLossPercent: cost && marketValue !== null ? (marketValue - cost) / cost * 100 : null,
      sector: cellText_(value('sector')) || 'Unknown',
      lastUpdated: isDate_(value('lastupdated')) ? Utilities.formatDate(value('lastupdated'), timeZone, 'MMM d, yyyy HH:mm') : ''
    });
  });
  return holdings;
}

/**
 * Gets sector allocation data (market value per sector, largest first)
 */
function getSectorAllocation() {
  try {
    const bySector = {};
    const unpriced = [];
    let totalValue = 0;
    readHoldings_().filter(holding => holding.shares === null || holding.shares > 0).forEach(holding => {
      if (holding.cost === null) return; // unreadable shares or cost: the dashboard names these
      if (holding.marketValue === null) {
        unpriced.push(holding.symbol);
        return;
      }
      bySector[holding.sector] = (bySector[holding.sector] || 0) + holding.marketValue;
      totalValue += holding.marketValue;
    });
    const allocation = Object.keys(bySector)
      .map(sector => ({
        sector: sector,
        value: roundMoney_(bySector[sector]),
        percentage: totalValue > 0 ? roundPercent_(bySector[sector] / totalValue * 100) : 0
      }))
      .sort((a, b) => b.value - a.value);
    return { success: true, currency: getSelectedCurrency(), allocation: allocation, totalValue: roundMoney_(totalValue), unresolvedPrices: unpriced };
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/** The dividend rows as numbers: a row without a Total Dividend uses Dividend Per Share x Shares Owned. */
function readDividends_() {
  const table = readTable_(DIVIDENDS_SHEET, ['Date', 'Symbol']);
  const timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const dividends = [];
  table.rows.forEach(row => {
    const value = key => (table.index[key] === undefined ? '' : row[table.index[key]]);
    const symbol = cellText_(value('symbol')).toUpperCase();
    const date = toDateKey_(value('date'), timeZone);
    if (!symbol && !date) return;
    const perShare = parseNumber_(value('dividendpershare'));
    const shares = parseNumber_(value('sharesowned'));
    let total = parseNumber_(value('totaldividend'));
    if (total === null && perShare !== null && shares !== null) total = perShare * shares;
    dividends.push({ date: date, symbol: symbol, perShare: perShare, shares: shares, total: total });
  });
  return dividends;
}

/**
 * Gets dividend income data, newest first.
 */
function getDividendIncome() {
  try {
    const timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    const yearAgo = addDaysToKey_(todayKey_(timeZone), -365);
    const all = readDividends_();
    let totalIncome = 0;
    let last12Months = 0;
    all.forEach(dividend => {
      if (dividend.total === null) return;
      totalIncome += dividend.total;
      if (dividend.date && dividend.date >= yearAgo) last12Months += dividend.total;
    });
    const dividends = all
      .map(dividend => ({
        date: dividend.date,
        dateText: dividend.date ? formatDateKey_(dividend.date) : '',
        symbol: dividend.symbol,
        perShare: dividend.perShare,
        shares: dividend.shares,
        total: dividend.total === null ? null : roundMoney_(dividend.total)
      }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return {
      success: true,
      currency: getSelectedCurrency(),
      dividends: dividends.slice(0, RECENT_DIVIDEND_LIMIT),
      count: dividends.length,
      totalIncome: roundMoney_(totalIncome),
      last12Months: roundMoney_(last12Months)
    };
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

// ---------------------------------------------------------------------------
// Purchases
// ---------------------------------------------------------------------------

/**
 * Adds a purchase: records it as a lot, adds the holding (or updates its shares and average cost) and
 * logs a BUY in the Transactions sheet.
 * @param {Object} stockData { symbol, companyName, shares, price, fees, sector, assetType, date ('yyyy-MM-dd'), notes }
 */
function addStock(stockData) {
  try {
    const input = stockData || {};
    const timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    const symbol = cellText_(input.symbol).toUpperCase();
    if (!SYMBOL_PATTERN.test(symbol)) throw new Error('Enter a valid ticker symbol, for example AAPL, BRK.B, NASDAQ:GOOG or BTC.');
    const shares = parseNumber_(input.shares);
    if (shares === null || shares <= 0) throw new Error('Units bought must be a number greater than zero.');
    const price = parseNumber_(input.price);
    if (price === null || price < 0) throw new Error('The purchase price must be a number (0 or more).');
    const fees = isBlank_(input.fees) ? 0 : parseNumber_(input.fees);
    if (fees === null || fees < 0) throw new Error('Fees must be a number (0 or more).');
    const companyName = cellText_(input.companyName);
    const sector = cellText_(input.sector);
    const notes = cellText_(input.notes);
    if (companyName.length > 100 || sector.length > 50 || notes.length > 500) throw new Error('The company name, sector or notes are too long.');
    const today = todayKey_(timeZone);
    const dateKey = isBlank_(input.date) ? today : dateKeyFromInput_(input.date);
    if (!dateKey) throw new Error('Enter a valid purchase date.');
    if (dateKey > today) throw new Error('The purchase date cannot be in the future.');
    const currency = getSelectedCurrency();
    const assetType = resolveAssetType_(symbol, input.assetType);

    return withDocumentLock_(() => {
      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const portfolio = readTable_(PORTFOLIO_SHEET, REQUIRED_PORTFOLIO_COLUMNS);
      const transactions = readTable_(TRANSACTIONS_SHEET, ['Date', 'Type', 'Symbol', 'Shares', 'Price']);
      const now = new Date();
      const purchaseDate = Utilities.parseDate(dateKey, timeZone, 'yyyy-MM-dd');
      const purchaseCost = shares * price + fees;
      const existingIndex = portfolio.rows.findIndex(row => cellText_(row[portfolio.index.symbol]).toUpperCase() === symbol);
      let averageCost;
      let note = '';
      let openingLot = null;

      if (existingIndex >= 0) {
        const rowNumber = existingIndex + 2;
        const existing = portfolio.rows[existingIndex];
        const oldShares = parseNumber_(existing[portfolio.index.shares]);
        const oldAverage = parseNumber_(existing[portfolio.index.avgcostbasis]);
        if (oldShares === null || oldAverage === null) {
          throw new Error('Row ' + rowNumber + ' of the Portfolio sheet has no valid Shares or Avg Cost Basis for ' + symbol + '. Fix it first.');
        }
        // Lots must account for the shares already in the row, or a later sale would be costed against
        // the new purchase alone: the difference becomes an opening-balance lot at the row's average cost.
        openingLot = ensureOpeningLot_(spreadsheet, symbol, oldShares, oldAverage);
        const totals = symbolTotalsFromLots_(spreadsheet, symbol);
        if (totals.shares > oldShares + EPSILON) {
          note = ' The Cost Basis Lots sheet holds ' + formatNumber_(totals.shares) + ' open units of ' + symbol + ' but the Portfolio sheet showed ' +
            formatNumber_(oldShares) + '; check the Remaining Shares of its lots.';
        }
        const newShares = oldShares + shares;
        averageCost = (oldShares * oldAverage + purchaseCost) / newShares;
        const sheet = portfolio.sheet;
        sheet.getRange(rowNumber, portfolio.index.shares + 1).setValue(newShares);
        sheet.getRange(rowNumber, portfolio.index.avgcostbasis + 1).setValue(averageCost);
        if (portfolio.index.lastupdated !== undefined) sheet.getRange(rowNumber, portfolio.index.lastupdated + 1).setValue(now);
        if (sector && portfolio.index.sector !== undefined && /^(unknown)?$/i.test(cellText_(existing[portfolio.index.sector]))) {
          sheet.getRange(rowNumber, portfolio.index.sector + 1).setValue(textCell_(sector));
        }
      } else {
        if (!isStandardPortfolioLayout_(portfolio)) {
          throw new Error('To add a new stock, the Portfolio columns must be in their original order (' + portfolioHeaders_(currency).join(', ') + ').');
        }
        const rowNumber = portfolio.sheet.getLastRow() + 1;
        averageCost = purchaseCost / shares;
        const row = holdingRow_(rowNumber, symbol, companyName, shares, averageCost, sector, now, currency, assetType);
        portfolio.sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
        formatPortfolioRow_(portfolio.sheet, rowNumber, currency);
      }

      const lot = appendLot_(spreadsheet, { symbol: symbol, date: purchaseDate, shares: shares, price: price, fees: fees, notes: notes });

      appendByHeaders_(transactions, transactions.sheet.getLastRow() + 1, {
        date: purchaseDate,
        type: 'BUY',
        symbol: textCell_(symbol),
        shares: shares,
        price: price,
        totalvalue: roundMoney_(shares * price),
        fees: fees,
        notes: textCell_(notes)
      });
      const units = assetType === 'crypto' ? 'units' : 'shares';
      return {
        success: true,
        lotId: lot.id,
        assetType: assetType,
        currency: currency,
        message: 'Added ' + formatNumber_(shares) + ' ' + units + ' of ' + symbol + ' at ' + formatMoney(price, currency) + ' as lot ' + lot.id +
          '. Average cost is now ' + formatMoney(averageCost, currency) + ' per unit.' +
          (openingLot ? ' The ' + formatNumber_(openingLot.shares) + ' units already in the Portfolio sheet were recorded as lot ' + openingLot.id + '.' : '') + note
      };
    });
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/** Number formats for one new Portfolio row (rows added below the formatted block). */
function formatPortfolioRow_(sheet, rowNumber, currency) {
  sheet.getRange(rowNumber, 4, 1, 4).setNumberFormat(currencyNumberFormat(currency));
  sheet.getRange(rowNumber, 8).setNumberFormat('0.00%');
  sheet.getRange(rowNumber, 10).setNumberFormat('yyyy-mm-dd hh:mm');
}

/**
 * Decides whether a symbol is a crypto asset. An explicit choice from the UI
 * wins; otherwise the shared currency list is consulted, since the crypto codes
 * it carries are exactly the ones GOOGLEFINANCE quotes as currency pairs.
 */
function resolveAssetType_(symbol, declaredType) {
  const declared = String(declaredType || '').toLowerCase();
  if (declared === 'crypto' || declared === 'equity') return declared;

  const code = String(symbol || '').trim().toUpperCase();
  const currencies = getCurrencies();
  for (let i = 0; i < currencies.length; i++) {
    if (currencies[i].code === code && currencies[i].type === 'crypto') return 'crypto';
  }
  return 'equity';
}

// ---------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------

/**
 * Checks the live prices: fills in price and value formulas that are missing (never replacing a
 * price you typed), records the time in Last Updated and lists symbols without a price.
 */
function refreshPrices() {
  try {
    return withDocumentLock_(() => {
      const portfolio = readTable_(PORTFOLIO_SHEET, REQUIRED_PORTFOLIO_COLUMNS);
      if (!portfolio.rows.length) return { success: true, message: 'No stocks to update.', checked: 0, unavailable: [], repaired: 0 };
      const repaired = fillMissingFormulas_(portfolio);
      SpreadsheetApp.flush();

      const holdings = readHoldings_();
      const unavailable = holdings.filter(holding => holding.price === null).map(holding => holding.symbol);
      const now = new Date();
      if (portfolio.index.lastupdated !== undefined) {
        const stampRange = portfolio.sheet.getRange(2, portfolio.index.lastupdated + 1, portfolio.rows.length, 1);
        stampRange.setValues(stampRange.getValues().map((cell, i) => [cellText_(portfolio.rows[i][portfolio.index.symbol]) ? now : cell[0]]));
      }
      const time = Utilities.formatDate(now, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'HH:mm');
      let message = 'Checked ' + holdings.length + ' holding(s) at ' + time + '. Prices come from Google Finance, update automatically and can be delayed by up to 20 minutes.';
      if (repaired) message += ' Added ' + repaired + ' missing formula(s).';
      if (unavailable.length) message += ' No price for: ' + unavailable.join(', ') + '. Check these symbols (for example NASDAQ:GOOG).';
      return { success: true, message: message, checked: holdings.length, unavailable: unavailable, repaired: repaired };
    });
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/** Fills empty Current Price, Market Value and Gain/Loss cells with their formulas (standard layout only). */
function fillMissingFormulas_(portfolio) {
  if (!isStandardPortfolioLayout_(portfolio)) return 0;
  const currency = getSelectedCurrency();
  const block = portfolio.sheet.getRange(2, 5, portfolio.rows.length, 4);
  const formulas = block.getFormulas();
  let repaired = 0;
  const updated = block.getValues().map((row, i) => {
    const symbol = cellText_(portfolio.rows[i][portfolio.index.symbol]);
    const assetType = resolveAssetType_(symbol, '');
    const template = holdingRow_(i + 2, symbol, symbol, 0, 0, '', null, currency, assetType).slice(4, 8);
    return row.map((cell, j) => {
      if (formulas[i][j]) return formulas[i][j];
      if (symbol && cell === '') {
        repaired += 1;
        return template[j];
      }
      return cell;
    });
  });
  if (repaired) block.setValues(updated);
  return repaired;
}

/** True when the Portfolio columns are in the order setup creates (the formulas rely on it). */
function isStandardPortfolioLayout_(portfolio) {
  const index = portfolio.index;
  const fixed = ['symbol', 'companyname', 'shares', 'avgcostbasis', 'currentprice', 'marketvalue'].every((key, i) => index[key] === i);
  const headers = portfolio.headers || [];
  return fixed && /^gainloss/.test(normalizeHeader_(headers[6])) && normalizeHeader_(headers[7]) === 'gainloss' &&
    index.sector === 8 && index.lastupdated === 9;
}

/**
 * Menu: Update Prices. Reports what was checked; prices themselves refresh by themselves.
 */
function updateStockPrices() {
  const ui = SpreadsheetApp.getUi();
  const result = refreshPrices();
  ui.alert('Update Prices', result.success ? result.message : result.error, ui.ButtonSet.OK);
  return result;
}

// ---------------------------------------------------------------------------
// Cost basis per lot
// ---------------------------------------------------------------------------

/**
 * Sequential lot identifier. The counter lives in document properties, so an
 * id is never reissued even after lot rows are deleted.
 */
function nextLotId_() {
  const properties = PropertiesService.getDocumentProperties();
  const next = parseInt(properties.getProperty('PORTFOLIIFY_LOT_SEQ') || '0', 10) + 1;
  properties.setProperty('PORTFOLIIFY_LOT_SEQ', String(next));
  return 'LOT-' + String(next).padStart(4, '0');
}

/**
 * Returns the lots sheet, creating it with headers when a spreadsheet predates
 * the feature. Never clears an existing sheet.
 */
function ensureLotsSheet_(spreadsheet) {
  const existing = spreadsheet.getSheetByName(LOTS_SHEET);
  if (existing && existing.getLastRow() > 0) return existing;
  setupLotsSheet(spreadsheet, false, spreadsheet.getSpreadsheetTimeZone());
  return spreadsheet.getSheetByName(LOTS_SHEET);
}

function ensureRealisedSheet_(spreadsheet) {
  const existing = spreadsheet.getSheetByName(REALISED_SHEET);
  if (existing && existing.getLastRow() > 0) return existing;
  setupRealisedGainsSheet(spreadsheet);
  return spreadsheet.getSheetByName(REALISED_SHEET);
}

/**
 * Appends one purchase lot. Cost basis includes the purchase fee, because that
 * is what the shares actually cost.
 */
function appendLot_(spreadsheet, lot) {
  const sheet = ensureLotsSheet_(spreadsheet);
  const id = nextLotId_();
  const cost = lot.shares * lot.price + (lot.fees || 0);
  const row = sanitizeRowValues_([
    id, lot.symbol, lot.date, lot.shares, lot.price, lot.fees || 0,
    cost, lot.shares, 'Open', lot.notes || ''
  ]);
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row]);
  return { id: id, cost: cost };
}

/**
 * Makes sure the lots account for the shares a Portfolio row already holds: when the row has more
 * shares than the open lots, the difference is recorded as an "opening balance" lot at the row's
 * average cost (date unknown). Returns that lot, or null when nothing was needed.
 */
function ensureOpeningLot_(spreadsheet, symbol, rowShares, rowAverageCost) {
  const totals = symbolTotalsFromLots_(spreadsheet, symbol);
  const missing = rowShares - totals.shares;
  if (!(missing > EPSILON) || !isFinite(rowAverageCost)) return null;
  const lot = { symbol: symbol, date: '', shares: missing, price: rowAverageCost, fees: 0, notes: 'Opening balance from the Portfolio sheet' };
  const appended = appendLot_(spreadsheet, lot);
  return { id: appended.id, shares: missing };
}

/**
 * Reads every lot in one pass.
 */
function readLots_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(LOTS_SHEET);
  if (!sheet || sheet.getLastRow() === 0) return { present: false, lots: [] };

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { present: true, lots: [] };

  const values = sheet.getRange(2, 1, lastRow - 1, LOT_COL.NOTES).getValues();
  const lots = [];

  values.forEach(function (row, index) {
    if (!row[LOT_COL.SYMBOL - 1]) return;
    const shares = parseNumber_(row[LOT_COL.SHARES - 1]) || 0;
    const remaining = parseNumber_(row[LOT_COL.REMAINING - 1]);
    const cost = parseNumber_(row[LOT_COL.COST - 1]) || 0;

    lots.push({
      row: index + 2,
      id: String(row[LOT_COL.ID - 1]),
      symbol: String(row[LOT_COL.SYMBOL - 1]).toUpperCase(),
      date: row[LOT_COL.DATE - 1],
      shares: shares,
      price: parseNumber_(row[LOT_COL.PRICE - 1]) || 0,
      fees: parseNumber_(row[LOT_COL.FEES - 1]) || 0,
      cost: cost,
      unitCost: shares > 0 ? cost / shares : 0,
      remaining: remaining === null ? shares : remaining,
      status: row[LOT_COL.STATUS - 1] || 'Open',
      notes: row[LOT_COL.NOTES - 1] || ''
    });
  });

  return { present: true, lots: lots };
}

/**
 * Open shares and remaining cost for one symbol, straight from the lots.
 */
function symbolTotalsFromLots_(spreadsheet, symbol) {
  const wanted = String(symbol).toUpperCase();
  const read = readLots_(spreadsheet);
  let shares = 0;
  let cost = 0;

  read.lots.forEach(function (lot) {
    if (lot.symbol !== wanted || lot.remaining <= 0) return;
    shares += lot.remaining;
    cost += lot.remaining * lot.unitCost;
  });

  return { shares: shares, cost: cost, lotsPresent: read.present };
}

/**
 * Lists the lots for the sidebar, grouped by symbol (dates as text in the spreadsheet's time zone).
 */
function getCostBasisLots() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timeZone = spreadsheet.getSpreadsheetTimeZone();
    const read = readLots_(spreadsheet);

    if (!read.present) {
      return {
        success: true,
        lotsPresent: false,
        lots: [],
        symbols: [],
        message: 'No "' + LOTS_SHEET + '" sheet yet. Run Setup Portfolio, or use ' +
          '"Build lots from transactions" to create lots from the BUY rows you already have.'
      };
    }

    const bySymbol = {};
    read.lots.forEach(function (lot) {
      if (!bySymbol[lot.symbol]) {
        bySymbol[lot.symbol] = { symbol: lot.symbol, lots: [], openShares: 0, openCost: 0 };
      }
      bySymbol[lot.symbol].lots.push({
        id: lot.id,
        date: toDateKey_(lot.date, timeZone),
        shares: lot.shares,
        remaining: lot.remaining,
        unitCost: Math.round(lot.unitCost * 1e6) / 1e6,
        status: lot.remaining > EPSILON ? 'Open' : 'Closed',
        notes: String(lot.notes)
      });
      if (lot.remaining > 0) {
        bySymbol[lot.symbol].openShares += lot.remaining;
        bySymbol[lot.symbol].openCost += lot.remaining * lot.unitCost;
      }
    });

    const symbols = Object.keys(bySymbol).map(function (symbol) {
      const entry = bySymbol[symbol];
      entry.averageUnitCost = entry.openShares > 0 ? entry.openCost / entry.openShares : 0;
      entry.lotCount = entry.lots.length;
      return entry;
    });

    return {
      success: true,
      lotsPresent: true,
      currency: getSelectedCurrency(),
      lotCount: read.lots.length,
      symbols: symbols,
      message: read.lots.length === 0 ? 'No lots recorded yet.' : ''
    };

  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/**
 * Sells shares against the lots actually held, so the realised gain is the real
 * one rather than an average-cost approximation.
 *
 * @param {Object} saleData - { symbol, shares, price, date ('yyyy-MM-dd'), fees, method, notes }
 *        method is FIFO (default), LIFO or HIFO (highest cost first).
 */
function sellShares(saleData) {
  try {
    const input = saleData || {};
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timeZone = spreadsheet.getSpreadsheetTimeZone();
    const symbol = cellText_(input.symbol).toUpperCase();
    const shares = parseNumber_(input.shares);
    const price = parseNumber_(input.price);
    const fees = isBlank_(input.fees) ? 0 : parseNumber_(input.fees);
    const method = cellText_(input.method).toUpperCase() || 'FIFO';

    if (!symbol) return { success: false, error: 'A symbol is required.' };
    if (shares === null || shares <= 0) return { success: false, error: 'Units sold must be greater than zero.' };
    if (price === null || price < 0) return { success: false, error: 'Sale price must be zero or more.' };
    if (fees === null || fees < 0) return { success: false, error: 'Sale fees must be zero or more.' };
    if (SELL_METHODS.indexOf(method) === -1) return { success: false, error: 'Lot selection must be one of ' + SELL_METHODS.join(', ') + '.' };
    const today = todayKey_(timeZone);
    const saleKey = isBlank_(input.date) ? today : dateKeyFromInput_(input.date);
    if (!saleKey) return { success: false, error: 'Sale date could not be read.' };
    if (saleKey > today) return { success: false, error: 'The sale date cannot be in the future.' };
    const saleDate = Utilities.parseDate(saleKey, timeZone, 'yyyy-MM-dd');
    const notes = cellText_(input.notes);

    return withDocumentLock_(() => {
      const lotsSheet = spreadsheet.getSheetByName(LOTS_SHEET);
      if (!lotsSheet || lotsSheet.getLastRow() < 2) {
        return {
          success: false,
          error: 'There is no "' + LOTS_SHEET + '" sheet with lots, so there is nothing to sell from. ' +
            'Add a purchase, or run "Build lots from transactions" first.'
        };
      }

      // Everything is checked before anything is written. The Portfolio row, when there is one, must
      // agree with the lots: shares in the row that no lot accounts for become an opening-balance lot
      // (written below, once the sale is known to work); more open lot shares than the row holds is refused.
      const portfolioSheet = spreadsheet.getSheetByName(PORTFOLIO_SHEET);
      let portfolio = null;
      let rowIndex = -1;
      if (portfolioSheet && portfolioSheet.getLastRow() > 0) {
        portfolio = readTable_(PORTFOLIO_SHEET, REQUIRED_PORTFOLIO_COLUMNS);
        rowIndex = portfolio.rows.findIndex(row => cellText_(row[portfolio.index.symbol]).toUpperCase() === symbol);
      }
      const transactionsSheet = spreadsheet.getSheetByName(TRANSACTIONS_SHEET);
      const transactions = transactionsSheet && transactionsSheet.getLastRow() > 0
        ? readTable_(TRANSACTIONS_SHEET, ['Date', 'Type', 'Symbol', 'Shares', 'Price'])
        : null;
      let rowShares = null;
      let rowAverage = null;
      let uncovered = 0;
      if (rowIndex >= 0) {
        rowShares = parseNumber_(portfolio.rows[rowIndex][portfolio.index.shares]);
        rowAverage = parseNumber_(portfolio.rows[rowIndex][portfolio.index.avgcostbasis]);
        if (rowShares !== null && rowAverage !== null) {
          const lotShares = symbolTotalsFromLots_(spreadsheet, symbol).shares;
          if (lotShares > rowShares + EPSILON) {
            return {
              success: false,
              error: 'The Cost Basis Lots sheet holds ' + formatNumber_(lotShares) + ' open units of ' + symbol + ' but the Portfolio sheet shows ' +
                formatNumber_(rowShares) + '. Make them agree (for example lower the Remaining Shares of the lots you already sold) and try again. Nothing was changed.'
            };
          }
          uncovered = Math.max(0, rowShares - lotShares);
        }
      }

      const isEligible = function (lot) {
        const bought = toDateKey_(lot.date, timeZone);
        return lot.symbol === symbol && lot.remaining > 0 && (!bought || bought <= saleKey);
      };
      const available = readLots_(spreadsheet).lots.filter(isEligible).reduce(function (sum, lot) { return sum + lot.remaining; }, 0) +
        (uncovered > EPSILON ? uncovered : 0);

      if (available <= EPSILON) {
        return { success: false, error: 'No open lots recorded for ' + symbol + (readLots_(spreadsheet).lots.some(lot => lot.symbol === symbol && lot.remaining > 0) ? ' bought on or before ' + saleKey : '') + '. Nothing was changed.' };
      }
      if (shares > available + EPSILON) {
        return {
          success: false,
          error: 'Recorded lots hold ' + formatNumber_(available) + ' units of ' + symbol +
            ', which is less than the ' + formatNumber_(shares) + ' you tried to sell. Nothing was changed.'
        };
      }
      if (uncovered > EPSILON) ensureOpeningLot_(spreadsheet, symbol, rowShares, rowAverage);
      const read = readLots_(spreadsheet);
      const open = read.lots.filter(isEligible);

      // Lot selection order
      const ordered = open.slice();
      if (method === 'LIFO') {
        ordered.sort(function (a, b) { return lotTime_(b.date) - lotTime_(a.date); });
      } else if (method === 'HIFO') {
        ordered.sort(function (a, b) { return b.unitCost - a.unitCost; });
      } else {
        ordered.sort(function (a, b) { return lotTime_(a.date) - lotTime_(b.date); });
      }

      let outstanding = shares;
      const consumed = [];

      for (let i = 0; i < ordered.length && outstanding > EPSILON; i++) {
        const lot = ordered[i];
        const take = Math.min(lot.remaining, outstanding);
        const costOfShares = take * lot.unitCost;
        // The sale fee belongs to the whole sale; split it across lots by units.
        const feeShare = shares > 0 ? fees * (take / shares) : 0;
        const proceeds = take * price - feeShare;

        consumed.push({
          lot: lot,
          shares: take,
          proceeds: proceeds,
          cost: costOfShares,
          gain: proceeds - costOfShares,
          holdingDays: holdingDays_(lot.date, saleDate, timeZone)
        });

        lot.remaining -= take;
        outstanding -= take;
      }

      // One write for the whole Remaining/Status block.
      const remainingBlock = read.lots.map(function (lot) {
        return [Math.round(lot.remaining * 1e8) / 1e8, lot.remaining > EPSILON ? 'Open' : 'Closed'];
      });
      lotsSheet.getRange(2, LOT_COL.REMAINING, lotsSheet.getLastRow() - 1, 2).setValues(
        padLotBlock_(lotsSheet, read.lots, remainingBlock));

      // One write for the realised-gain rows.
      const realisedSheet = ensureRealisedSheet_(spreadsheet);
      const realisedRows = consumed.map(function (entry) {
        return sanitizeRowValues_([
          saleDate, symbol, entry.lot.id, entry.lot.date, entry.shares, price,
          entry.proceeds, entry.cost, entry.gain, entry.holdingDays
        ]);
      });
      realisedSheet.getRange(realisedSheet.getLastRow() + 1, 1, realisedRows.length, realisedRows[0].length).setValues(realisedRows);

      // Transaction record
      if (transactions) {
        appendByHeaders_(transactions, transactionsSheet.getLastRow() + 1, {
          date: saleDate,
          type: 'SELL',
          symbol: textCell_(symbol),
          shares: shares,
          price: price,
          totalvalue: roundMoney_(shares * price),
          fees: fees,
          notes: textCell_(notes || (method + ' lot selection'))
        });
      }

      // Summary row: shares reduced by the units sold, average cost recomputed from the surviving lots.
      const totals = symbolTotalsFromLots_(spreadsheet, symbol);
      if (rowIndex >= 0) {
        const rowNumber = rowIndex + 2;
        const sheet = portfolio.sheet;
        const remainingShares = rowShares === null ? totals.shares : Math.max(0, rowShares - shares);
        sheet.getRange(rowNumber, portfolio.index.shares + 1).setValue(remainingShares);
        if (totals.shares > EPSILON && Math.abs(totals.shares - remainingShares) < 1e-6) {
          sheet.getRange(rowNumber, portfolio.index.avgcostbasis + 1).setValue(totals.cost / totals.shares);
        }
      }

      const realisedGain = consumed.reduce(function (sum, entry) { return sum + entry.gain; }, 0);
      const proceeds = consumed.reduce(function (sum, entry) { return sum + entry.proceeds; }, 0);

      return {
        success: true,
        currency: getSelectedCurrency(),
        symbol: symbol,
        sharesSold: shares,
        method: method,
        proceeds: roundMoney_(proceeds),
        costOfSharesSold: roundMoney_(consumed.reduce(function (sum, entry) { return sum + entry.cost; }, 0)),
        realisedGain: roundMoney_(realisedGain),
        lotsUsed: consumed.map(function (entry) {
          return {
            lotId: entry.lot.id,
            shares: entry.shares,
            unitCost: Math.round(entry.lot.unitCost * 1e6) / 1e6,
            gain: roundMoney_(entry.gain),
            holdingDays: entry.holdingDays
          };
        }),
        remainingShares: totals.shares,
        message: 'Sold ' + formatNumber_(shares) + ' units of ' + symbol + ' from ' + consumed.length +
          ' lot' + (consumed.length === 1 ? '' : 's') + ' using ' + method + '.'
      };
    });
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

/**
 * The Remaining/Status block for every row of the lots range, including rows without a symbol (which
 * keep their current values), so one setValues call covers the whole range.
 */
function padLotBlock_(lotsSheet, lots, remainingBlock) {
  const rows = lotsSheet.getLastRow() - 1;
  const current = lotsSheet.getRange(2, LOT_COL.REMAINING, rows, 2).getValues();
  lots.forEach(function (lot, i) { current[lot.row - 2] = remainingBlock[i]; });
  return current;
}

function lotTime_(value) {
  const date = isDate_(value) ? value : new Date(value);
  const time = date.getTime();
  return isNaN(time) ? 0 : time;
}

/** Whole days between a lot's purchase and the sale, by calendar day in the spreadsheet's time zone ('' when the purchase date is unknown). */
function holdingDays_(purchase, sale, timeZone) {
  const start = toDateKey_(purchase, timeZone);
  const end = toDateKey_(sale, timeZone);
  if (!start || !end) return '';
  const days = (keyToUtc_(end) - keyToUtc_(start)) / 86400000;
  return Math.max(0, Math.round(days));
}

function keyToUtc_(key) {
  const parts = key.split('-').map(Number);
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

/**
 * Creates lots from BUY rows already in the Transactions sheet, for portfolios
 * that predate lot tracking. Nothing is invented: a lot is only written for a
 * transaction row that exists, and a row already represented by a lot is
 * skipped, so running this twice does not duplicate. SELL rows are not applied
 * to the lots (the sale would have to be costed against specific lots); the result says how many there are.
 */
function importLotsFromTransactions() {
  try {
    return withDocumentLock_(() => {
      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const timeZone = spreadsheet.getSpreadsheetTimeZone();
      const transactionsSheet = spreadsheet.getSheetByName(TRANSACTIONS_SHEET);

      if (!transactionsSheet) {
        return { success: false, error: 'No "' + TRANSACTIONS_SHEET + '" sheet found.' };
      }

      const lastRow = transactionsSheet.getLastRow();
      if (lastRow < 2) {
        return { success: true, created: 0, skipped: 0, message: 'No transactions to build lots from.' };
      }

      const rows = transactionsSheet.getRange(2, 1, lastRow - 1, 8).getValues();
      const existing = readLots_(spreadsheet);

      // A lot already imported is identified by symbol + date + units + price.
      const seen = {};
      existing.lots.forEach(function (lot) {
        seen[lotKey_(lot.symbol, lot.date, lot.shares, lot.price, timeZone)] = true;
      });

      const newRows = [];
      let skipped = 0;
      let sellRows = 0;

      rows.forEach(function (row) {
        const type = String(row[1] || '').toUpperCase();
        const symbol = String(row[2] || '').trim().toUpperCase();
        if (type === 'SELL' && symbol) sellRows++;
        const shares = parseNumber_(row[3]);
        const price = parseNumber_(row[4]);
        const fees = parseNumber_(row[6]) || 0;

        if (type !== 'BUY' || !symbol || !shares || shares <= 0 || price === null || price < 0) return;

        const key = lotKey_(symbol, row[0], shares, price, timeZone);
        if (seen[key]) { skipped++; return; }
        seen[key] = true;

        newRows.push(sanitizeRowValues_([
          nextLotId_(), symbol, row[0], shares, price, fees,
          shares * price + fees, shares, 'Open', 'Built from transaction row'
        ]));
      });

      if (newRows.length) {
        const lotsSheet = ensureLotsSheet_(spreadsheet);
        lotsSheet.getRange(lotsSheet.getLastRow() + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
      }

      const sellNote = sellRows
        ? ' ' + sellRows + ' SELL row' + (sellRows === 1 ? '' : 's') + ' in Transactions ' + (sellRows === 1 ? 'was' : 'were') +
          ' not applied to the lots: record sales with "Record sale" on the Lots tab, or lower the Remaining Shares of the lots by hand.'
        : '';
      return {
        success: true,
        created: newRows.length,
        skipped: skipped,
        sellRows: sellRows,
        message: (newRows.length === 0
          ? 'Every BUY transaction already has a lot. Nothing was added.'
          : newRows.length + ' lot' + (newRows.length === 1 ? '' : 's') + ' created from BUY transactions' +
            (skipped ? ', ' + skipped + ' already present' : '') + '.') + sellNote
      };
    });
  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

function lotKey_(symbol, date, shares, price, timeZone) {
  // Same-day granularity: transaction dates carry a time, lot dates may not.
  return [String(symbol).toUpperCase(), toDateKey_(date, timeZone) || '', Number(shares), Number(price)].join('|');
}

function importLotsFromTransactionsFromMenu() {
  const ui = SpreadsheetApp.getUi();
  const result = importLotsFromTransactions();

  if (!result.success) {
    ui.alert('Could not build lots', result.error, ui.ButtonSet.OK);
    return;
  }
  ui.alert('Lots built from transactions', result.message, ui.ButtonSet.OK);
}

// ---------------------------------------------------------------------------
// Realised vs unrealised gain, dividend yield on cost
// ---------------------------------------------------------------------------

/**
 * Splits gain into the part already banked (from the lots actually sold) and
 * the part still on paper, and reports dividend yield on cost per symbol.
 *
 * Where the data does not exist — no lots, no current price, no dividends —
 * that is stated rather than filled in with a placeholder.
 */
function getGainSummary() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const currency = getSelectedCurrency();
    const read = readLots_(spreadsheet);

    if (!read.present || read.lots.length === 0) {
      return {
        success: true,
        lotsPresent: read.present,
        currency: currency,
        symbols: [],
        realisedGain: null,
        unrealisedGain: null,
        message: read.present
          ? 'No lots recorded yet, so there is no cost basis to measure gain against. ' +
            'Add a holding, or run "Build lots from transactions".'
          : 'No "' + LOTS_SHEET + '" sheet yet. Run Setup Portfolio or "Build lots from transactions".'
      };
    }

    // Current prices come from the Portfolio sheet, where GOOGLEFINANCE has
    // already resolved them (or not, which is reported).
    const prices = {};
    const unresolvedPrices = [];
    if (spreadsheet.getSheetByName(PORTFOLIO_SHEET) && spreadsheet.getSheetByName(PORTFOLIO_SHEET).getLastRow() > 0) {
      readHoldings_().forEach(function (holding) {
        if (holding.shares !== null && holding.shares <= 0) return;
        if (holding.price === null) unresolvedPrices.push(holding.symbol);
        else prices[holding.symbol] = holding.price;
      });
    }

    // Dividends received per symbol
    const dividends = {};
    if (spreadsheet.getSheetByName(DIVIDENDS_SHEET) && spreadsheet.getSheetByName(DIVIDENDS_SHEET).getLastRow() > 0) {
      readDividends_().forEach(function (dividend) {
        if (!dividend.symbol) return;
        dividends[dividend.symbol] = (dividends[dividend.symbol] || 0) + (dividend.total || 0);
      });
    }

    // Realised gain per symbol, from the realised-gain ledger
    const realised = {};
    let realisedTotal = 0;
    const realisedSheet = spreadsheet.getSheetByName(REALISED_SHEET);
    if (realisedSheet && realisedSheet.getLastRow() > 1) {
      const values = realisedSheet.getRange(2, 1, realisedSheet.getLastRow() - 1, 9).getValues();
      values.forEach(function (row) {
        const symbol = String(row[1] || '').toUpperCase();
        if (!symbol) return;
        const gain = parseNumber_(row[8]) || 0;
        realised[symbol] = (realised[symbol] || 0) + gain;
        realisedTotal += gain;
      });
    }

    const bySymbol = {};
    read.lots.forEach(function (lot) {
      if (!bySymbol[lot.symbol]) {
        bySymbol[lot.symbol] = {
          symbol: lot.symbol, openShares: 0, openCost: 0, lotCount: 0, closedLots: 0
        };
      }
      const entry = bySymbol[lot.symbol];
      entry.lotCount++;
      if (lot.remaining > 0) {
        entry.openShares += lot.remaining;
        entry.openCost += lot.remaining * lot.unitCost;
      } else {
        entry.closedLots++;
      }
    });

    let unrealisedTotal = 0;
    let unrealisedKnown = false;

    const symbols = Object.keys(bySymbol).map(function (symbol) {
      const entry = bySymbol[symbol];
      const price = Object.prototype.hasOwnProperty.call(prices, symbol) ? prices[symbol] : null;

      entry.currentPrice = price;
      entry.marketValue = price === null ? null : entry.openShares * price;
      entry.unrealisedGain = price === null || entry.openShares <= 0 ? null : entry.marketValue - entry.openCost;
      entry.realisedGain = realised[symbol] || 0;
      entry.dividends = dividends[symbol] || 0;
      // Yield on cost measures income against what the open lots cost.
      entry.yieldOnCost = entry.openCost > 0 ? (entry.dividends / entry.openCost) * 100 : null;
      entry.averageUnitCost = entry.openShares > 0 ? entry.openCost / entry.openShares : 0;

      if (entry.unrealisedGain !== null) {
        unrealisedTotal += entry.unrealisedGain;
        unrealisedKnown = true;
      }
      return entry;
    });

    symbols.sort(function (a, b) { return b.openCost - a.openCost; });

    return {
      success: true,
      lotsPresent: true,
      currency: currency,
      symbols: symbols,
      realisedGain: realisedTotal,
      unrealisedGain: unrealisedKnown ? unrealisedTotal : null,
      unresolvedPrices: unresolvedPrices,
      priceNote: unresolvedPrices.length
        ? 'No usable price for ' + unresolvedPrices.join(', ') +
          '. Those holdings are left out of the unrealised figure rather than counted as zero.'
        : '',
      dividendNote: Object.keys(dividends).length === 0
        ? 'No dividend rows recorded, so yield on cost cannot be calculated yet.'
        : '',
      rateNote: 'Prices come from GOOGLEFINANCE inside the sheet and lag the market by about 10-20 minutes.'
    };

  } catch (error) {
    return { success: false, error: errorMessage_(error) };
  }
}

// ---------------------------------------------------------------------------
// Currency
// ---------------------------------------------------------------------------

/**
 * Everything the sidebar needs to render the currency picker.
 */
function getCurrencyState() {
  return {
    success: true,
    selected: getSelectedCurrency(),
    currencies: getCurrencies(),
    rateNote: 'Crypto and cross-currency quotes come from GOOGLEFINANCE inside the sheet ' +
      'and lag the market by about 10-20 minutes.'
  };
}

/**
 * Sets the document currency, re-formats the money columns, and re-points
 * crypto price formulas at the new quote currency. Stored amounts are not
 * converted — they are the numbers the user entered.
 */
function setDocumentCurrency(code) {
  try {
    const wanted = cellText_(code).toUpperCase();
    if (!getCurrencies().some(function (c) { return c.code === wanted; })) {
      return { success: false, error: 'Unknown currency "' + truncate_(cellText_(code), 20) + '". Nothing was changed.', message: 'Unknown currency. Nothing was changed.' };
    }
    return withDocumentLock_(() => {
      const result = setSelectedCurrency(wanted);
      const applied = applyCurrencyFormatting();
      return {
        success: true,
        currency: result.currency,
        sheetsUpdated: applied.sheetsUpdated,
        cryptoRepriced: applied.cryptoRepriced,
        message: 'Amounts now display as ' + formatMoney(1234567.89, result.currency) +
          '. Existing figures were re-formatted, not converted.' +
          (applied.cryptoRepriced
            ? ' ' + applied.cryptoRepriced + ' crypto holding(s) are now quoted against ' + result.currency.code + '.'
            : '')
      };
    });
  } catch (error) {
    return { success: false, error: errorMessage_(error), message: 'Failed to set currency: ' + errorMessage_(error) };
  }
}

/**
 * Applies the selected currency's number format to the money columns and
 * repoints crypto price formulas at the new quote currency.
 */
function applyCurrencyFormatting() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const currency = getSelectedCurrency();
  const format = currencyNumberFormat(currency);
  let sheetsUpdated = 0;
  let cryptoRepriced = 0;

  const plan = [
    { name: PORTFOLIO_SHEET, ranges: [[4, 4]], headers: { 7: 'Gain/Loss (' + currency.code + ')' } },
    { name: TRANSACTIONS_SHEET, ranges: [[5, 3]], headers: {} },
    { name: DIVIDENDS_SHEET, ranges: [[3, 1], [5, 1]], headers: {} },
    {
      name: LOTS_SHEET,
      ranges: [[LOT_COL.PRICE, 3]],
      headers: { 7: 'Cost Basis (' + currency.code + ')' }
    },
    {
      name: REALISED_SHEET,
      ranges: [[6, 4]],
      headers: {
        7: 'Proceeds (' + currency.code + ')',
        8: 'Cost of Shares Sold (' + currency.code + ')',
        9: 'Realised Gain (' + currency.code + ')'
      }
    },
    { name: ANALYSIS_SHEET, ranges: [], headers: {} }
  ];

  plan.forEach(function (entry) {
    const sheet = spreadsheet.getSheetByName(entry.name);
    if (!sheet || sheet.getLastRow() === 0) return;
    const rows = Math.max(sheet.getMaxRows() - 1, 1);

    entry.ranges.forEach(function (span) {
      sheet.getRange(2, span[0], rows, span[1]).setNumberFormat(format);
    });
    Object.keys(entry.headers).forEach(function (col) {
      sheet.getRange(1, Number(col)).setValue(entry.headers[col]);
    });
    if (entry.name === ANALYSIS_SHEET) {
      sheet.getRange(2, 2, 3, 1).setNumberFormat(format);
      sheet.getRange(6, 2).setNumberFormat(format);
      sheet.getRange(11, 2, 40, 1).setNumberFormat(format);
    }
    sheetsUpdated++;
  });

  // Crypto holdings are quoted as a pair against the document currency, so the
  // formula has to follow the currency. Equity formulas are left alone.
  const portfolioSheet = spreadsheet.getSheetByName(PORTFOLIO_SHEET);
  if (portfolioSheet && portfolioSheet.getLastRow() > 1) {
    const rows = portfolioSheet.getLastRow() - 1;
    const symbols = portfolioSheet.getRange(2, 1, rows, 1).getValues();
    const formulas = portfolioSheet.getRange(2, 5, rows, 1).getFormulas();

    for (let i = 0; i < rows; i++) {
      const symbol = String(symbols[i][0] || '').toUpperCase();
      const existing = formulas[i][0] || '';
      // Only price formulas that quote a currency pair are crypto; a price typed by hand stays as it is.
      if (symbol && /CURRENCY:/i.test(existing)) {
        const wanted = priceFormula_(i + 2, 'crypto', currency);
        if (wanted !== existing) {
          portfolioSheet.getRange(i + 2, 5).setFormula(wanted);
          cryptoRepriced++;
        }
      }
    }
  }

  return { success: true, currency: currency, sheetsUpdated: sheetsUpdated, cryptoRepriced: cryptoRepriced };
}

/**
 * Menu currency picker, for users who work from the menu rather than the
 * sidebar dropdown.
 */
function chooseCurrencyFromMenu() {
  const ui = SpreadsheetApp.getUi();
  const current = getSelectedCurrency();
  const codes = getCurrencies().map(function (c) { return c.code; });

  const response = ui.prompt(
    'Set currency',
    'Currency code to use for this spreadsheet (currently ' + current.code + ').\n\n' +
    codes.join(', '),
    ui.ButtonSet.OK_CANCEL);

  if (response.getSelectedButton() !== ui.Button.OK) return;

  const wanted = String(response.getResponseText() || '').trim().toUpperCase();
  if (!wanted) return;

  if (codes.indexOf(wanted) === -1) {
    ui.alert('Unknown currency', wanted + ' is not in the list. Nothing was changed.', ui.ButtonSet.OK);
    return;
  }

  const result = setDocumentCurrency(wanted);
  ui.alert(result.success ? 'Currency set' : 'Error', result.message, ui.ButtonSet.OK);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Reads a sheet as { sheet, index (normalized header -> column), headers, width, rows }. Throws a
 * friendly error when the sheet or a required column is missing.
 */
function readTable_(sheetName, requiredColumns) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet) throw new Error('The ' + sheetName + ' sheet was not found. Run Setup Portfolio first.');
  if (sheet.getLastRow() === 0) throw new Error('The ' + sheetName + ' sheet is empty. Run Setup Portfolio to add its headers.');
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  const index = headerIndex_(values[0]);
  const missing = (requiredColumns || []).filter(name => index[normalizeHeader_(name)] === undefined);
  if (missing.length) throw new Error('The ' + sheetName + ' sheet needs these columns in row 1: ' + missing.join(', ') + '.');
  return { sheet: sheet, index: index, headers: values[0], width: values[0].length, rows: values.slice(1) };
}

/** Writes a row, putting each value in the column whose header matches its key. */
function appendByHeaders_(table, rowNumber, valuesByKey) {
  const row = new Array(table.width).fill('');
  Object.keys(valuesByKey).forEach(key => {
    if (table.index[key] !== undefined) row[table.index[key]] = valuesByKey[key];
  });
  table.sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
}

/**
 * Maps normalized header text to column indexes ('Gain/Loss (NGN)' -> 'gainlossngn',
 * 'Total Value' -> 'totalvalue'). A header that normalizes to an earlier one gets a '2' suffix.
 */
function headerIndex_(headerRow) {
  const index = {};
  headerRow.forEach((header, i) => {
    let key = normalizeHeader_(header);
    if (!key) return;
    if (index[key] !== undefined) key += '2';
    if (index[key] === undefined) index[key] = i;
  });
  return index;
}

function normalizeHeader_(value) {
  return cellText_(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function withDocumentLock_(fn) {
  const lock = LockService.getDocumentLock();
  if (!lock) return fn();
  if (!lock.tryLock(20000)) throw new Error('Portfoliify is busy with another change in this spreadsheet. Please try again in a few seconds.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function errorMessage_(error) {
  return String(error && error.message ? error.message : error).replace(/^Exception:\s*/, '');
}

function truncate_(text, max) {
  const value = String(text);
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
}

function cellText_(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function isBlank_(value) {
  return value === null || value === undefined || cellText_(value) === '';
}

function isDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime());
}

/** Text written with a leading apostrophe stays text (never a formula, number or date). */
function textCell_(text) {
  return text ? "'" + text : '';
}

/** Numbers, or text such as "1,250.50" or "$150". Formula errors (#N/A), "Loading..." and other text give null. */
function parseNumber_(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value !== 'string' || /^\s*(#|loading)/i.test(value)) return null;
  const text = value.replace(/[^0-9.-]/g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return Number(text);
}

function roundMoney_(value) {
  return Math.round(value * 100) / 100;
}

function roundPercent_(value) {
  return Math.round(value * 100) / 100;
}

function formatNumber_(value) {
  return String(Math.round(value * 1e8) / 1e8);
}

function todayKey_(timeZone) {
  return Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
}

function toDateKey_(value, timeZone) {
  if (isDate_(value)) return Utilities.formatDate(value, timeZone, 'yyyy-MM-dd');
  return dateKeyFromInput_(value) || '';
}

/** 'yyyy-MM-dd' from the date picker, validated (no February 30). */
function dateKeyFromInput_(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cellText_(value));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]) ? match[0] : null;
}

function addDaysToKey_(key, days) {
  const parts = key.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days)), 'UTC', 'yyyy-MM-dd');
}

function formatDateKey_(key) {
  const parts = key.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])), 'UTC', 'MMM d, yyyy');
}

/**
 * Neutralises spreadsheet formula injection on the way into a cell.
 *
 * A cell whose value starts with = + - or @ is a formula, not text. Anything
 * that reached this add-on from outside — something typed into a form, pasted
 * from a spreadsheet, imported from a file — would otherwise be written as a
 * LIVE formula: =IMPORTXML(...) can post a neighbouring cell to another site,
 * and =HYPERLINK(...) puts a link in the sheet that its owner never wrote.
 *
 * A leading apostrophe tells Sheets to store the value as literal text. The
 * apostrophe is a formatting marker, not part of the value, so what the user
 * typed is what they read back.
 */
function sanitizeCellValue_(value) {
  if (typeof value !== 'string') {
    return value;
  }
  // A plain number, signed or not, cannot be a formula. Left alone so "-2"
  // stays a number rather than becoming text.
  if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value.trim())) {
    return value;
  }
  // The formula parser ignores leading whitespace, so look past it.
  if (/^\s*[=+\-@]/.test(value)) {
    return "'" + value;
  }
  return value;
}

/**
 * sanitizeCellValue_ across one row.
 */
function sanitizeRowValues_(row) {
  return (row || []).map(sanitizeCellValue_);
}
