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

/**
 * Creates menu when add-on is installed
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Creates custom menu in the spreadsheet
 */
function onOpen() {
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
  const html = HtmlService.createTemplateFromFile('sidebar')
    .evaluate()
    .setTitle('Portfoliify')
    .setWidth(400);

  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Shows help dialog
 */
function showHelp() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('Portfoliify Help',
    'Portfoliify helps you track your stock portfolio:\n\n' +
    '• Real-time stock price tracking\n' +
    '• Portfolio performance analysis\n' +
    '• Sector and industry allocation\n' +
    '• Dividend tracking\n' +
    '• Gain/loss calculations\n\n' +
    'Use "Setup Portfolio" to initialize your portfolio.',
    ui.ButtonSet.OK);
}

/**
 * Sets up the portfolio tracking system
 */
function setupPortfolio() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

    const confirmation = confirmDestructiveSetup_(spreadsheet,
      [PORTFOLIO_SHEET, TRANSACTIONS_SHEET, DIVIDENDS_SHEET, LOTS_SHEET, REALISED_SHEET]);
    if (!confirmation.proceed) {
      return { success: false, cancelled: true, error: confirmation.message, message: confirmation.message };
    }

    const currency = getSelectedCurrency();

    setupPortfolioSheet(spreadsheet);
    setupTransactionsSheet(spreadsheet);
    setupDividendsSheet(spreadsheet);
    setupLotsSheet(spreadsheet);
    setupRealisedGainsSheet(spreadsheet);
    setupAnalysisSheet(spreadsheet);

    const ui = getUiSafe_();
    if (ui) {
      ui.alert('Setup Complete',
        'Portfolio system ready. Amounts are shown in ' + currency.name + ' (' + currency.code + ').\n\n' +
        'Every purchase is recorded as its own lot, so a symbol bought three times keeps three ' +
        'cost bases and a sale is costed against the lots actually sold.',
        ui.ButtonSet.OK);
    }

    return {
      success: true,
      currency: currency,
      message: 'Portfolio system setup completed. Amounts are in ' + currency.code + '.'
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Sets up portfolio holdings sheet
 */
function setupPortfolioSheet(spreadsheet) {
  const sheet = clearOrCreateSheet_(spreadsheet, PORTFOLIO_SHEET);
  const currency = getSelectedCurrency();
  const moneyFormat = currencyNumberFormat(currency);

  const headers = [
    'Symbol', 'Company Name', 'Shares', 'Avg Cost Basis', 'Current Price',
    'Market Value', 'Gain/Loss (' + currency.code + ')', 'Gain/Loss %', 'Sector', 'Last Updated'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sheet.getRange(1, 1, 1, headers.length).setBackground('#4285f4');
  sheet.getRange(1, 1, 1, headers.length).setFontColor('white');

  // Add sample data
  const sampleData = [
    ['AAPL', 'Apple Inc.', 10, 150, '=GOOGLEFINANCE("AAPL","price")', '=C2*E2', '=F2-(C2*D2)', '=(F2-(C2*D2))/(C2*D2)', 'Technology', '=NOW()'],
    ['GOOGL', 'Alphabet Inc.', 5, 120, '=GOOGLEFINANCE("GOOGL","price")', '=C3*E3', '=F3-(C3*D3)', '=(F3-(C3*D3))/(C3*D3)', 'Technology', '=NOW()'],
    ['MSFT', 'Microsoft Corporation', 8, 200, '=GOOGLEFINANCE("MSFT","price")', '=C4*E4', '=F4-(C4*D4)', '=(F4-(C4*D4))/(C4*D4)', 'Technology', '=NOW()']
  ];

  sheet.getRange(2, 1, sampleData.length, headers.length).setValues(sampleData);

  // Format columns in the document currency
  sheet.getRange(2, 4, 100, 4).setNumberFormat(moneyFormat); // Avg Cost, Price, Market Value, Gain/Loss
  sheet.getRange(2, 8, 100, 1).setNumberFormat('0.00%'); // Gain/Loss %

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Returns a sheet emptied of its contents, creating it when absent.
 * getSheetByName returns null rather than throwing, so this is checked
 * explicitly instead of relying on a TypeError.
 */
function clearOrCreateSheet_(spreadsheet, name) {
  const existing = spreadsheet.getSheetByName(name);
  if (existing) {
    existing.clear();
    return existing;
  }
  return spreadsheet.insertSheet(name);
}

/**
 * Sets up transactions tracking sheet
 */
function setupTransactionsSheet(spreadsheet) {
  const sheet = clearOrCreateSheet_(spreadsheet, TRANSACTIONS_SHEET);
  const moneyFormat = currencyNumberFormat(getSelectedCurrency());

  const headers = [
    'Date', 'Type', 'Symbol', 'Shares', 'Price', 'Total Value', 'Fees', 'Notes'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sheet.getRange(1, 1, 1, headers.length).setBackground('#34a853');
  sheet.getRange(1, 1, 1, headers.length).setFontColor('white');

  // Add sample transactions
  const sampleData = [
    [new Date('2024-01-15'), 'BUY', 'AAPL', 10, 150, 1500, 5, 'Initial purchase'],
    [new Date('2024-02-01'), 'BUY', 'GOOGL', 5, 120, 600, 3, 'Tech diversification'],
    [new Date('2024-03-01'), 'BUY', 'MSFT', 8, 200, 1600, 4, 'Growth investment']
  ];

  sheet.getRange(2, 1, sampleData.length, headers.length).setValues(sampleData);

  // Format columns
  sheet.getRange(2, 1, 100, 1).setNumberFormat('yyyy-mm-dd'); // Date
  sheet.getRange(2, 5, 100, 3).setNumberFormat(moneyFormat); // Price, Total Value, Fees

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Cost basis is tracked per lot, not per symbol: buying the same symbol three
 * times keeps three purchase dates and three prices, which is what a sale has
 * to be costed against.
 */
function setupLotsSheet(spreadsheet) {
  const sheet = clearOrCreateSheet_(spreadsheet, LOTS_SHEET);
  const currency = getSelectedCurrency();
  const moneyFormat = currencyNumberFormat(currency);

  const headers = [
    'Lot ID', 'Symbol', 'Purchase Date', 'Shares', 'Price per Share', 'Fees',
    'Cost Basis (' + currency.code + ')', 'Remaining Shares', 'Status', 'Notes'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold').setBackground('#673ab7').setFontColor('white');
  sheet.setFrozenRows(1);

  sheet.getRange(2, LOT_COL.DATE, 500, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, LOT_COL.PRICE, 500, 3).setNumberFormat(moneyFormat); // Price, Fees, Cost Basis

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Realised gains, one row per lot consumed by a sale, so the figure can always
 * be traced back to the lots it came from.
 */
function setupRealisedGainsSheet(spreadsheet) {
  const sheet = clearOrCreateSheet_(spreadsheet, REALISED_SHEET);
  const currency = getSelectedCurrency();
  const moneyFormat = currencyNumberFormat(currency);

  const headers = [
    'Sale Date', 'Symbol', 'Lot ID', 'Lot Purchase Date', 'Shares Sold', 'Sale Price',
    'Proceeds (' + currency.code + ')', 'Cost of Shares Sold (' + currency.code + ')',
    'Realised Gain (' + currency.code + ')', 'Holding Days'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold').setBackground('#0f9d58').setFontColor('white');
  sheet.setFrozenRows(1);

  sheet.getRange(2, 1, 500, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, 4, 500, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, 6, 500, 4).setNumberFormat(moneyFormat);

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up dividends tracking sheet
 */
function setupDividendsSheet(spreadsheet) {
  const sheet = clearOrCreateSheet_(spreadsheet, DIVIDENDS_SHEET);
  const moneyFormat = currencyNumberFormat(getSelectedCurrency());

  const headers = [
    'Date', 'Symbol', 'Dividend Per Share', 'Shares Owned', 'Total Dividend', 'Yield %', 'Notes'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sheet.getRange(1, 1, 1, headers.length).setBackground('#ff9800');
  sheet.getRange(1, 1, 1, headers.length).setFontColor('white');

  // Format columns
  sheet.getRange(2, 1, 100, 1).setNumberFormat('yyyy-mm-dd'); // Date
  sheet.getRange(2, 3, 100, 1).setNumberFormat(moneyFormat); // Dividend Per Share
  sheet.getRange(2, 5, 100, 1).setNumberFormat(moneyFormat); // Total Dividend
  sheet.getRange(2, 6, 100, 1).setNumberFormat('0.00%'); // Yield %

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up analysis and metrics sheet
 */
function setupAnalysisSheet(spreadsheet) {
  const sheet = clearOrCreateSheet_(spreadsheet, ANALYSIS_SHEET);
  const moneyFormat = currencyNumberFormat(getSelectedCurrency());

  // Portfolio Summary Section
  sheet.getRange(1, 1).setValue('Portfolio Summary');
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(14);

  const summaryLabels = [
    'Total Portfolio Value:',
    'Total Invested:',
    'Total Gain/Loss:',
    'Total Return %:',
    'Total Dividend Income:',
    'Number of Holdings:'
  ];

  // Note: cost basis must use SUMPRODUCT — SUM() of an array product yields #VALUE!.
  // Ranges start at row 2 so the text headers are never multiplied.
  const summaryFormulas = [
    '=SUM(Portfolio!F:F)',
    '=SUMPRODUCT(Portfolio!C2:C,Portfolio!D2:D)',
    '=B2-B3',
    '=IF(B3=0,0,B4/B3)',
    '=SUM(Dividends!E:E)',
    '=COUNTA(Portfolio!A:A)-1'
  ];

  sheet.getRange(2, 1, summaryLabels.length, 1).setValues(summaryLabels.map(label => [label]));
  sheet.getRange(2, 2, summaryFormulas.length, 1).setValues(summaryFormulas.map(formula => [formula]));

  // Format summary values
  sheet.getRange(2, 2, 5, 1).setNumberFormat(moneyFormat);
  sheet.getRange(5, 2).setNumberFormat('0.00%');

  // Sector Allocation Section
  sheet.getRange(9, 1).setValue('Sector Allocation');
  sheet.getRange(9, 1).setFontWeight('bold').setFontSize(14);

  const sectorHeaders = ['Sector', 'Market Value', 'Allocation %'];
  sheet.getRange(10, 1, 1, sectorHeaders.length).setValues([sectorHeaders]);
  sheet.getRange(10, 1, 1, sectorHeaders.length).setFontWeight('bold');

  sheet.autoResizeColumns(1, 3);
}

/**
 * Parses a numeric cell that may hold an unresolved GOOGLEFINANCE result.
 * Returns null when the value is an error/loading placeholder rather than a
 * number, so callers can surface it instead of silently treating it as 0.
 */
function parseNumericCell_(value) {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'number') return isNaN(value) ? null : value;

  const text = String(value).trim();
  if (!text) return null;
  // Spreadsheet error values (#N/A, #ERROR!, #REF!, ...) and the GOOGLEFINANCE
  // "Loading..." placeholder are read back as strings.
  if (text.charAt(0) === '#' || /^loading/i.test(text)) return null;

  const num = parseFloat(text.replace(/[$,\s]/g, ''));
  return isNaN(num) ? null : num;
}

/**
 * Gets portfolio summary data
 */
function getPortfolioSummary() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const portfolioSheet = spreadsheet.getSheetByName('Portfolio');
    const analysisSheet = spreadsheet.getSheetByName('Analysis');

    if (!portfolioSheet || !analysisSheet) {
      return { success: false, error: 'Portfolio sheets not found. Please setup portfolio first.' };
    }

    const data = portfolioSheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, summary: { totalValue: 0, totalGainLoss: 0, totalReturn: 0, holdings: 0, unresolvedPrices: [] } };
    }

    // Calculate summary metrics
    let totalValue = 0;
    let totalCost = 0;
    const unresolvedPrices = [];
    const holdings = data.slice(1).filter(row => row[0]); // Skip header and empty rows

    holdings.forEach(holding => {
      const shares = parseNumericCell_(holding[2]) || 0;
      const avgCost = parseNumericCell_(holding[3]) || 0;
      const currentPrice = parseNumericCell_(holding[4]);

      totalCost += shares * avgCost;

      if (currentPrice === null) {
        // GOOGLEFINANCE has not resolved this symbol. Treating it as 0 would
        // silently understate the portfolio, so report it instead.
        unresolvedPrices.push(String(holding[0]));
      } else {
        totalValue += shares * currentPrice;
      }
    });

    const totalGainLoss = totalValue - totalCost;
    const totalReturn = totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0;

    return {
      success: true,
      currency: getSelectedCurrency(),
      summary: {
        totalValue: totalValue,
        totalCost: totalCost,
        totalGainLoss: totalGainLoss,
        totalReturn: totalReturn,
        holdings: holdings.length,
        unresolvedPrices: unresolvedPrices
      }
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Gets portfolio holdings
 */
function getPortfolioHoldings() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName('Portfolio');

    if (!sheet) {
      return { success: false, error: 'Portfolio sheet not found' };
    }

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, holdings: [] };
    }

    const headers = data[0];
    const holdings = data.slice(1)
      .filter(row => row[0]) // Filter out empty rows
      .map(row => {
        const holding = {};
        headers.forEach((header, index) => {
          holding[header] = row[index];
        });
        return holding;
      });

    return { success: true, holdings: holdings };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Adds a new stock to the portfolio
 */
function addStock(stockData) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const portfolioSheet = spreadsheet.getSheetByName(PORTFOLIO_SHEET);
    const transactionsSheet = spreadsheet.getSheetByName(TRANSACTIONS_SHEET);

    if (!portfolioSheet || !transactionsSheet) {
      return { success: false, error: 'Portfolio sheets not found. Please setup portfolio first.' };
    }

    const symbol = String(stockData.symbol || '').trim().toUpperCase();
    const shares = parseFloat(stockData.shares);
    const price = parseFloat(stockData.price);
    const fees = parseFloat(stockData.fees) || 0;

    if (!symbol) return { success: false, error: 'A symbol is required.' };
    if (!isFinite(shares) || shares <= 0) return { success: false, error: 'Units bought must be greater than zero.' };
    if (!isFinite(price) || price < 0) return { success: false, error: 'Purchase price must be zero or more.' };

    const purchaseDate = stockData.date ? new Date(stockData.date) : new Date();
    if (isNaN(purchaseDate.getTime())) {
      return { success: false, error: 'Purchase date could not be read.' };
    }

    const currency = getSelectedCurrency();
    const assetType = resolveAssetType_(symbol, stockData.assetType);

    // Record the purchase as its own lot before touching the summary row, so
    // the lot ledger is always the source of truth for cost basis.
    const lot = appendLot_(spreadsheet, {
      symbol: symbol,
      date: purchaseDate,
      shares: shares,
      price: price,
      fees: fees,
      notes: stockData.notes || ''
    });

    // Check if the symbol already has a summary row
    const existingData = portfolioSheet.getDataRange().getValues();
    const rowIndex = existingData.findIndex(row => String(row[0]).toUpperCase() === symbol);

    if (rowIndex > 0) {
      // Recompute shares and average cost from every open lot rather than
      // from the row's previous average, which drifts as lots are sold.
      const totals = symbolTotalsFromLots_(spreadsheet, symbol);
      portfolioSheet.getRange(rowIndex + 1, 3, 1, 2).setValues([[
        totals.shares,
        totals.shares > 0 ? totals.cost / totals.shares : 0
      ]]);
    } else {
      const targetRow = portfolioSheet.getLastRow() + 1;
      const newRow = [
        symbol,
        stockData.companyName || symbol,
        shares,
        (shares * price + fees) / shares,
        priceFormulaForSymbol_(symbol, assetType, currency),
        `=C${targetRow}*E${targetRow}`,
        `=F${targetRow}-(C${targetRow}*D${targetRow})`,
        `=IF(C${targetRow}*D${targetRow}=0,0,(F${targetRow}-(C${targetRow}*D${targetRow}))/(C${targetRow}*D${targetRow}))`,
        stockData.sector || (assetType === 'crypto' ? 'Crypto' : 'Unknown'),
        new Date()
      ];

      portfolioSheet.getRange(targetRow, 1, 1, newRow.length).setValues([sanitizeRowValues_(newRow)]);
    }

    // Add transaction record
    transactionsSheet.appendRow(sanitizeRowValues_([
      purchaseDate,
      'BUY',
      symbol,
      shares,
      price,
      shares * price,
      fees,
      stockData.notes || ''
    ]));

    return {
      success: true,
      lotId: lot.id,
      assetType: assetType,
      currency: currency,
      message: `Added ${shares} ${assetType === 'crypto' ? 'units' : 'shares'} of ${symbol} as lot ${lot.id}`
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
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

/**
 * The GOOGLEFINANCE formula that prices a holding.
 *
 * Equities are quoted by ticker. Crypto is quoted as a currency pair against
 * the document currency — GOOGLEFINANCE handles both, so no external API, no
 * API key and no extra OAuth scope. Prices lag the market by 10-20 minutes.
 */
function priceFormulaForSymbol_(symbol, assetType, currency) {
  const code = String(symbol || '').trim().toUpperCase();
  const quote = (currency && currency.code) ? currency.code : getSelectedCurrency().code;

  if (resolveAssetType_(code, assetType) === 'crypto') {
    if (code === quote) return '=1';
    return `=GOOGLEFINANCE("CURRENCY:${code}${quote}")`;
  }
  return `=GOOGLEFINANCE("${code}","price")`;
}

/**
 * Updates stock prices using GOOGLEFINANCE
 */
function updateStockPrices() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName('Portfolio');

    if (!sheet) {
      return { success: false, error: 'Portfolio sheet not found' };
    }

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, message: 'No stocks to update' };
    }

    // Update timestamp in the last column
    const lastColumn = sheet.getLastColumn();
    const dataRows = data.length - 1;

    for (let i = 2; i <= dataRows + 1; i++) {
      if (data[i-1][0]) { // If there's a symbol
        sheet.getRange(i, lastColumn).setValue(new Date());
      }
    }

    // Force recalculation
    SpreadsheetApp.flush();

    return { success: true, message: 'Stock prices updated successfully' };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Gets sector allocation data
 */
function getSectorAllocation() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName('Portfolio');

    if (!sheet) {
      return { success: false, error: 'Portfolio sheet not found' };
    }

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, allocation: [] };
    }

    const holdings = data.slice(1).filter(row => row[0]);
    const sectorMap = {};
    const unresolvedPrices = [];
    let totalValue = 0;

    holdings.forEach(holding => {
      const sector = holding[8] || 'Unknown';
      const marketValue = parseNumericCell_(holding[5]);

      if (marketValue === null) {
        unresolvedPrices.push(String(holding[0]));
        return;
      }

      if (!sectorMap[sector]) {
        sectorMap[sector] = 0;
      }
      sectorMap[sector] += marketValue;
      totalValue += marketValue;
    });

    const allocation = Object.entries(sectorMap).map(([sector, value]) => ({
      sector: sector,
      value: value,
      percentage: totalValue > 0 ? (value / totalValue) * 100 : 0
    }));

    return { success: true, allocation: allocation, unresolvedPrices: unresolvedPrices };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Gets dividend income data
 */
function getDividendIncome() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName('Dividends');

    if (!sheet) {
      return { success: false, error: 'Dividends sheet not found' };
    }

    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, dividends: [], totalIncome: 0 };
    }

    const headers = data[0];
    const dividends = data.slice(1)
      .filter(row => row[0])
      .map(row => {
        const dividend = {};
        headers.forEach((header, index) => {
          dividend[header] = row[index];
        });
        return dividend;
      });

    const totalIncome = dividends.reduce((sum, div) => sum + (div['Total Dividend'] || 0), 0);

    return { success: true, dividends: dividends, totalIncome: totalIncome };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/* ------------------------------------------------------------------ *
 * Cost basis per lot
 * ------------------------------------------------------------------ */

/**
 * Sequential lot identifier. The counter lives in document properties, so an
 * id is never reissued even after lot rows are deleted.
 */
function nextLotId_() {
  const properties = PropertiesService.getDocumentProperties();
  const next = parseInt(properties.getProperty('PORTFOLIIFY_LOT_SEQ') || '0', 10) + 1;
  properties.setProperty('PORTFOLIIFY_LOT_SEQ', String(next));
  return 'LOT-' + ('0000' + next).slice(-4);
}

/**
 * Returns the lots sheet, creating it with headers when a spreadsheet predates
 * the feature. Never clears an existing sheet.
 */
function ensureLotsSheet_(spreadsheet) {
  const existing = spreadsheet.getSheetByName(LOTS_SHEET);
  if (existing) return existing;
  setupLotsSheet(spreadsheet);
  return spreadsheet.getSheetByName(LOTS_SHEET);
}

function ensureRealisedSheet_(spreadsheet) {
  const existing = spreadsheet.getSheetByName(REALISED_SHEET);
  if (existing) return existing;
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

  sheet.appendRow(sanitizeRowValues_([
    id, lot.symbol, lot.date, lot.shares, lot.price, lot.fees || 0,
    cost, lot.shares, 'Open', lot.notes || ''
  ]));

  return { id: id, cost: cost };
}

/**
 * Reads every lot in one pass.
 */
function readLots_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(LOTS_SHEET);
  if (!sheet) return { present: false, lots: [] };

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { present: true, lots: [] };

  const values = sheet.getRange(2, 1, lastRow - 1, LOT_COL.NOTES).getValues();
  const lots = [];

  values.forEach(function (row, index) {
    if (!row[LOT_COL.SYMBOL - 1]) return;
    const shares = parseNumericCell_(row[LOT_COL.SHARES - 1]) || 0;
    const remaining = parseNumericCell_(row[LOT_COL.REMAINING - 1]);
    const cost = parseNumericCell_(row[LOT_COL.COST - 1]) || 0;

    lots.push({
      row: index + 2,
      id: row[LOT_COL.ID - 1],
      symbol: String(row[LOT_COL.SYMBOL - 1]).toUpperCase(),
      date: row[LOT_COL.DATE - 1],
      shares: shares,
      price: parseNumericCell_(row[LOT_COL.PRICE - 1]) || 0,
      fees: parseNumericCell_(row[LOT_COL.FEES - 1]) || 0,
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
 * Lists the lots for the sidebar, grouped by symbol.
 */
function getCostBasisLots() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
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
      bySymbol[lot.symbol].lots.push(lot);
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
      lots: read.lots,
      symbols: symbols,
      message: read.lots.length === 0 ? 'No lots recorded yet.' : ''
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Sells shares against the lots actually held, so the realised gain is the real
 * one rather than an average-cost approximation.
 *
 * @param {Object} saleData - { symbol, shares, price, date, fees, method, notes }
 *        method is FIFO (default), LIFO or HIFO (highest cost first).
 */
function sellShares(saleData) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const symbol = String((saleData && saleData.symbol) || '').trim().toUpperCase();
    const shares = parseFloat(saleData && saleData.shares);
    const price = parseFloat(saleData && saleData.price);
    const fees = parseFloat(saleData && saleData.fees) || 0;
    const method = String((saleData && saleData.method) || 'FIFO').toUpperCase();

    if (!symbol) return { success: false, error: 'A symbol is required.' };
    if (!isFinite(shares) || shares <= 0) return { success: false, error: 'Units sold must be greater than zero.' };
    if (!isFinite(price) || price < 0) return { success: false, error: 'Sale price must be zero or more.' };

    const saleDate = saleData && saleData.date ? new Date(saleData.date) : new Date();
    if (isNaN(saleDate.getTime())) return { success: false, error: 'Sale date could not be read.' };

    const lotsSheet = spreadsheet.getSheetByName(LOTS_SHEET);
    if (!lotsSheet) {
      return {
        success: false,
        error: 'There is no "' + LOTS_SHEET + '" sheet, so there are no lots to sell from. ' +
          'Run "Build lots from transactions" first.'
      };
    }

    const read = readLots_(spreadsheet);
    const open = read.lots.filter(function (lot) { return lot.symbol === symbol && lot.remaining > 0; });
    const available = open.reduce(function (sum, lot) { return sum + lot.remaining; }, 0);

    if (available <= 0) {
      return { success: false, error: 'No open lots recorded for ' + symbol + '. Nothing was changed.' };
    }
    if (shares > available + 1e-9) {
      return {
        success: false,
        error: 'Recorded lots hold ' + available + ' units of ' + symbol +
          ', which is less than the ' + shares + ' you tried to sell. Nothing was changed.'
      };
    }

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

    for (let i = 0; i < ordered.length && outstanding > 1e-9; i++) {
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
        holdingDays: holdingDays_(lot.date, saleDate)
      });

      lot.remaining -= take;
      outstanding -= take;
    }

    // One write for the whole Remaining/Status block.
    const remainingBlock = read.lots.map(function (lot) {
      return [lot.remaining, lot.remaining > 1e-9 ? 'Open' : 'Closed'];
    });
    if (remainingBlock.length) {
      lotsSheet.getRange(2, LOT_COL.REMAINING, remainingBlock.length, 2).setValues(remainingBlock);
    }

    // One write for the realised-gain rows.
    const realisedSheet = ensureRealisedSheet_(spreadsheet);
    const realisedRows = consumed.map(function (entry) {
      return [
        saleDate, symbol, entry.lot.id, entry.lot.date, entry.shares, price,
        entry.proceeds, entry.cost, entry.gain, entry.holdingDays
      ];
    });
    if (realisedRows.length) {
      realisedSheet.getRange(realisedSheet.getLastRow() + 1, 1, realisedRows.length, realisedRows[0].length)
        .setValues(realisedRows);
    }

    // Transaction record
    const transactionsSheet = spreadsheet.getSheetByName(TRANSACTIONS_SHEET);
    if (transactionsSheet) {
      transactionsSheet.appendRow([
        saleDate, 'SELL', symbol, shares, price, shares * price, fees,
        (saleData && saleData.notes) || (method + ' lot selection')
      ]);
    }

    // Summary row: shares and average cost recomputed from the surviving lots.
    const totals = symbolTotalsFromLots_(spreadsheet, symbol);
    const portfolioSheet = spreadsheet.getSheetByName(PORTFOLIO_SHEET);
    if (portfolioSheet) {
      const portfolioValues = portfolioSheet.getDataRange().getValues();
      const rowIndex = portfolioValues.findIndex(function (row) {
        return String(row[0]).toUpperCase() === symbol;
      });
      if (rowIndex > 0) {
        portfolioSheet.getRange(rowIndex + 1, 3, 1, 2).setValues([[
          totals.shares,
          totals.shares > 0 ? totals.cost / totals.shares : 0
        ]]);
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
      proceeds: proceeds,
      costOfSharesSold: consumed.reduce(function (sum, entry) { return sum + entry.cost; }, 0),
      realisedGain: realisedGain,
      lotsUsed: consumed.map(function (entry) {
        return {
          lotId: entry.lot.id,
          shares: entry.shares,
          unitCost: entry.lot.unitCost,
          gain: entry.gain,
          holdingDays: entry.holdingDays
        };
      }),
      remainingShares: totals.shares,
      message: 'Sold ' + shares + ' units of ' + symbol + ' from ' + consumed.length +
        ' lot' + (consumed.length === 1 ? '' : 's') + ' using ' + method + '.'
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

function lotTime_(value) {
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  return isNaN(time) ? 0 : time;
}

function holdingDays_(purchase, sale) {
  const start = lotTime_(purchase);
  const end = lotTime_(sale);
  if (!start || !end) return '';
  return Math.max(0, Math.round((end - start) / 86400000));
}

/**
 * Creates lots from BUY rows already in the Transactions sheet, for portfolios
 * that predate lot tracking. Nothing is invented: a lot is only written for a
 * transaction row that exists, and a row already represented by a lot is
 * skipped, so running this twice does not duplicate.
 */
function importLotsFromTransactions() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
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
      seen[lotKey_(lot.symbol, lot.date, lot.shares, lot.price)] = true;
    });

    const newRows = [];
    let skipped = 0;

    rows.forEach(function (row) {
      const type = String(row[1] || '').toUpperCase();
      const symbol = String(row[2] || '').trim().toUpperCase();
      const shares = parseNumericCell_(row[3]);
      const price = parseNumericCell_(row[4]);
      const fees = parseNumericCell_(row[6]) || 0;

      if (type !== 'BUY' || !symbol || !shares || shares <= 0 || price === null) return;

      const key = lotKey_(symbol, row[0], shares, price);
      if (seen[key]) { skipped++; return; }
      seen[key] = true;

      newRows.push([
        nextLotId_(), symbol, row[0], shares, price, fees,
        shares * price + fees, shares, 'Open', 'Built from transaction row'
      ]);
    });

    if (newRows.length) {
      const lotsSheet = ensureLotsSheet_(spreadsheet);
      lotsSheet.getRange(lotsSheet.getLastRow() + 1, 1, newRows.length, newRows[0].length)
        .setValues(newRows);
    }

    return {
      success: true,
      created: newRows.length,
      skipped: skipped,
      message: newRows.length === 0
        ? 'Every BUY transaction already has a lot. Nothing was added.'
        : newRows.length + ' lot' + (newRows.length === 1 ? '' : 's') + ' created from BUY transactions' +
          (skipped ? ', ' + skipped + ' already present' : '') + '.'
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

function lotKey_(symbol, date, shares, price) {
  const time = lotTime_(date);
  // Same-day granularity: transaction dates carry a time, lot dates may not.
  const day = time ? Math.floor(time / 86400000) : 0;
  return [String(symbol).toUpperCase(), day, Number(shares), Number(price)].join('|');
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

/* ------------------------------------------------------------------ *
 * Realised vs unrealised gain, dividend yield on cost
 * ------------------------------------------------------------------ */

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
    const portfolioSheet = spreadsheet.getSheetByName(PORTFOLIO_SHEET);
    if (portfolioSheet && portfolioSheet.getLastRow() > 1) {
      const values = portfolioSheet.getRange(2, 1, portfolioSheet.getLastRow() - 1, 5).getValues();
      values.forEach(function (row) {
        const symbol = String(row[0] || '').toUpperCase();
        if (!symbol) return;
        const price = parseNumericCell_(row[4]);
        if (price === null) unresolvedPrices.push(symbol);
        else prices[symbol] = price;
      });
    }

    // Dividends received per symbol
    const dividends = {};
    const dividendsSheet = spreadsheet.getSheetByName(DIVIDENDS_SHEET);
    if (dividendsSheet && dividendsSheet.getLastRow() > 1) {
      const values = dividendsSheet.getRange(2, 1, dividendsSheet.getLastRow() - 1, 5).getValues();
      values.forEach(function (row) {
        const symbol = String(row[1] || '').toUpperCase();
        if (!symbol) return;
        dividends[symbol] = (dividends[symbol] || 0) + (parseNumericCell_(row[4]) || 0);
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
        const gain = parseNumericCell_(row[8]) || 0;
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
      entry.unrealisedGain = price === null ? null : entry.marketValue - entry.openCost;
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
    return { success: false, error: error.toString() };
  }
}

/* ------------------------------------------------------------------ *
 * Currency
 * ------------------------------------------------------------------ */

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
    const result = setSelectedCurrency(code);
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
  } catch (error) {
    return { success: false, error: error.toString(), message: 'Failed to set currency: ' + error.message };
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
    }
  ];

  plan.forEach(function (entry) {
    const sheet = spreadsheet.getSheetByName(entry.name);
    if (!sheet) return;
    const rows = Math.max(sheet.getLastRow() - 1, 1);

    entry.ranges.forEach(function (span) {
      sheet.getRange(2, span[0], rows, span[1]).setNumberFormat(format);
    });
    Object.keys(entry.headers).forEach(function (col) {
      sheet.getRange(1, Number(col)).setValue(entry.headers[col]);
    });
    sheetsUpdated++;
  });

  // Crypto holdings are quoted as a pair against the document currency, so the
  // formula has to follow the currency. Equity formulas are left alone.
  const portfolioSheet = spreadsheet.getSheetByName(PORTFOLIO_SHEET);
  if (portfolioSheet && portfolioSheet.getLastRow() > 1) {
    const rows = portfolioSheet.getLastRow() - 1;
    const symbols = portfolioSheet.getRange(2, 1, rows, 1).getValues();
    const formulas = portfolioSheet.getRange(2, 5, rows, 1).getFormulas();
    const next = [];
    let changed = false;

    for (let i = 0; i < rows; i++) {
      const symbol = String(symbols[i][0] || '').toUpperCase();
      const existing = formulas[i][0] || '';
      if (symbol && resolveAssetType_(symbol, '') === 'crypto') {
        const wanted = priceFormulaForSymbol_(symbol, 'crypto', currency);
        next.push([wanted]);
        if (wanted !== existing) { changed = true; cryptoRepriced++; }
      } else {
        next.push([existing]);
      }
    }

    if (changed) {
      portfolioSheet.getRange(2, 5, rows, 1).setFormulas(next);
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

/**
 * Menu action handlers
 */
function addStockDialog() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('Add New Stock',
    'Use the Portfoliify sidebar to add stocks to your portfolio with detailed information.',
    ui.ButtonSet.OK);
}

/**
 * Returns the spreadsheet UI, or null when there is no UI context
 * (installable triggers, API executions). Callers must treat null as
 * "cannot ask the user".
 */
function getUiSafe_() {
  try {
    return SpreadsheetApp.getUi();
  } catch (e) {
    return null;
  }
}

/**
 * Guards setup routines that rebuild sheets from scratch.
 * Returns { proceed: boolean, message: string }. Setup is silent on first
 * run (nothing to lose). When sheets already hold data the user must
 * confirm; without a UI context we never destroy data.
 */
function confirmDestructiveSetup_(spreadsheet, sheetNames) {
  const populated = [];

  sheetNames.forEach(function(name) {
    const sheet = spreadsheet.getSheetByName(name);
    if (!sheet) return;
    const rows = sheet.getLastRow() - 1;
    if (rows > 0) {
      populated.push('• ' + name + ' — ' + rows + ' row' + (rows === 1 ? '' : 's'));
    }
  });

  if (populated.length === 0) {
    return { proceed: true, message: '' };
  }

  const ui = getUiSafe_();
  if (!ui) {
    return {
      proceed: false,
      message: 'Setup aborted: existing holdings were found and there is no UI ' +
        'available to confirm erasing them. Run Setup from the Portfoliify menu.'
    };
  }

  const response = ui.alert('Existing data will be erased',
    'Setup rebuilds these sheets from scratch. The following data will be ' +
    'permanently erased and replaced with sample holdings:\n\n' +
    populated.join('\n') +
    '\n\nThis cannot be undone. Continue?',
    ui.ButtonSet.YES_NO);

  if (response !== ui.Button.YES) {
    return { proceed: false, message: 'Setup cancelled. No data was changed.' };
  }

  return { proceed: true, message: '' };
}

/**
 * Helper function to include HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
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
