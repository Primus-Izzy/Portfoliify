/**
 * Portfoliify - Stock portfolio tracking and analysis
 * Author: Isreal Oyarinde
 */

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
    .createAddonMenu('Portfoliify')
    .addItem('Open Portfolio Dashboard', 'openSidebar')
    .addSeparator()
    .addItem('Setup Portfolio', 'setupPortfolio')
    .addItem('Add Stock', 'addStockDialog')
    .addItem('Update Prices', 'updateStockPrices')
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
    'Portfoliify helps you track your stock portfolio:\\n\\n' +
    '• Real-time stock price tracking\\n' +
    '• Portfolio performance analysis\\n' +
    '• Sector and industry allocation\\n' +
    '• Dividend tracking\\n' +
    '• Gain/loss calculations\\n\\n' +
    'Use "Setup Portfolio" to initialize your portfolio.',
    ui.ButtonSet.OK);
}

/**
 * Sets up the portfolio tracking system
 */
function setupPortfolio() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

    setupPortfolioSheet(spreadsheet);
    setupTransactionsSheet(spreadsheet);
    setupDividendsSheet(spreadsheet);
    setupAnalysisSheet(spreadsheet);

    SpreadsheetApp.getUi().alert('Setup Complete',
      'Portfolio system ready! Start adding stocks to track your investments.',
      SpreadsheetApp.getUi().ButtonSet.OK);

    return { success: true, message: 'Portfolio system setup completed' };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Sets up portfolio holdings sheet
 */
function setupPortfolioSheet(spreadsheet) {
  let sheet;
  try {
    sheet = spreadsheet.getSheetByName('Portfolio');
    sheet.clear();
  } catch (e) {
    sheet = spreadsheet.insertSheet('Portfolio');
  }

  const headers = [
    'Symbol', 'Company Name', 'Shares', 'Avg Cost Basis', 'Current Price',
    'Market Value', 'Gain/Loss $', 'Gain/Loss %', 'Sector', 'Last Updated'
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

  // Format columns
  sheet.getRange(2, 4, 100, 1).setNumberFormat('$#,##0.00'); // Avg Cost Basis
  sheet.getRange(2, 5, 100, 1).setNumberFormat('$#,##0.00'); // Current Price
  sheet.getRange(2, 6, 100, 1).setNumberFormat('$#,##0.00'); // Market Value
  sheet.getRange(2, 7, 100, 1).setNumberFormat('$#,##0.00'); // Gain/Loss $
  sheet.getRange(2, 8, 100, 1).setNumberFormat('0.00%'); // Gain/Loss %

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up transactions tracking sheet
 */
function setupTransactionsSheet(spreadsheet) {
  let sheet;
  try {
    sheet = spreadsheet.getSheetByName('Transactions');
    sheet.clear();
  } catch (e) {
    sheet = spreadsheet.insertSheet('Transactions');
  }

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
  sheet.getRange(2, 1, 100, 1).setNumberFormat('mm/dd/yyyy'); // Date
  sheet.getRange(2, 5, 100, 1).setNumberFormat('$#,##0.00'); // Price
  sheet.getRange(2, 6, 100, 1).setNumberFormat('$#,##0.00'); // Total Value
  sheet.getRange(2, 7, 100, 1).setNumberFormat('$#,##0.00'); // Fees

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up dividends tracking sheet
 */
function setupDividendsSheet(spreadsheet) {
  let sheet;
  try {
    sheet = spreadsheet.getSheetByName('Dividends');
    sheet.clear();
  } catch (e) {
    sheet = spreadsheet.insertSheet('Dividends');
  }

  const headers = [
    'Date', 'Symbol', 'Dividend Per Share', 'Shares Owned', 'Total Dividend', 'Yield %', 'Notes'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sheet.getRange(1, 1, 1, headers.length).setBackground('#ff9800');
  sheet.getRange(1, 1, 1, headers.length).setFontColor('white');

  // Format columns
  sheet.getRange(2, 1, 100, 1).setNumberFormat('mm/dd/yyyy'); // Date
  sheet.getRange(2, 3, 100, 1).setNumberFormat('$#,##0.00'); // Dividend Per Share
  sheet.getRange(2, 5, 100, 1).setNumberFormat('$#,##0.00'); // Total Dividend
  sheet.getRange(2, 6, 100, 1).setNumberFormat('0.00%'); // Yield %

  sheet.autoResizeColumns(1, headers.length);
}

/**
 * Sets up analysis and metrics sheet
 */
function setupAnalysisSheet(spreadsheet) {
  let sheet;
  try {
    sheet = spreadsheet.getSheetByName('Analysis');
    sheet.clear();
  } catch (e) {
    sheet = spreadsheet.insertSheet('Analysis');
  }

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

  const summaryFormulas = [
    '=SUM(Portfolio!F:F)',
    '=SUM(Portfolio!C:C*Portfolio!D:D)',
    '=B2-B3',
    '=B4/B3',
    '=SUM(Dividends!E:E)',
    '=COUNTA(Portfolio!A:A)-1'
  ];

  sheet.getRange(2, 1, summaryLabels.length, 1).setValues(summaryLabels.map(label => [label]));
  sheet.getRange(2, 2, summaryFormulas.length, 1).setValues(summaryFormulas.map(formula => [formula]));

  // Format summary values
  sheet.getRange(2, 2, 5, 1).setNumberFormat('$#,##0.00');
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
      return { success: true, summary: { totalValue: 0, totalGainLoss: 0, totalReturn: 0, holdings: 0 } };
    }

    // Calculate summary metrics
    let totalValue = 0;
    let totalCost = 0;
    const holdings = data.slice(1).filter(row => row[0]); // Skip header and empty rows

    holdings.forEach(holding => {
      const shares = holding[2] || 0;
      const avgCost = holding[3] || 0;
      const currentPrice = holding[4] || 0;

      totalCost += shares * avgCost;
      totalValue += shares * currentPrice;
    });

    const totalGainLoss = totalValue - totalCost;
    const totalReturn = totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0;

    return {
      success: true,
      summary: {
        totalValue: totalValue,
        totalCost: totalCost,
        totalGainLoss: totalGainLoss,
        totalReturn: totalReturn,
        holdings: holdings.length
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
    const portfolioSheet = spreadsheet.getSheetByName('Portfolio');
    const transactionsSheet = spreadsheet.getSheetByName('Transactions');

    if (!portfolioSheet || !transactionsSheet) {
      return { success: false, error: 'Portfolio sheets not found. Please setup portfolio first.' };
    }

    // Check if stock already exists
    const existingData = portfolioSheet.getDataRange().getValues();
    const existingStock = existingData.find(row => row[0] === stockData.symbol);

    if (existingStock) {
      // Update existing holding
      const rowIndex = existingData.findIndex(row => row[0] === stockData.symbol) + 1;
      const currentShares = existingStock[2] || 0;
      const currentAvgCost = existingStock[3] || 0;

      const newShares = currentShares + stockData.shares;
      const newAvgCost = ((currentShares * currentAvgCost) + (stockData.shares * stockData.price)) / newShares;

      portfolioSheet.getRange(rowIndex, 3).setValue(newShares); // Shares
      portfolioSheet.getRange(rowIndex, 4).setValue(newAvgCost); // Avg Cost Basis
    } else {
      // Add new stock
      const newRow = [
        stockData.symbol,
        stockData.companyName,
        stockData.shares,
        stockData.price,
        `=GOOGLEFINANCE("${stockData.symbol}","price")`,
        `=C${portfolioSheet.getLastRow() + 1}*E${portfolioSheet.getLastRow() + 1}`,
        `=F${portfolioSheet.getLastRow() + 1}-(C${portfolioSheet.getLastRow() + 1}*D${portfolioSheet.getLastRow() + 1})`,
        `=(F${portfolioSheet.getLastRow() + 1}-(C${portfolioSheet.getLastRow() + 1}*D${portfolioSheet.getLastRow() + 1}))/(C${portfolioSheet.getLastRow() + 1}*D${portfolioSheet.getLastRow() + 1})`,
        stockData.sector || 'Unknown',
        new Date()
      ];

      portfolioSheet.appendRow(newRow);
    }

    // Add transaction record
    const transactionRow = [
      new Date(),
      'BUY',
      stockData.symbol,
      stockData.shares,
      stockData.price,
      stockData.shares * stockData.price,
      stockData.fees || 0,
      stockData.notes || ''
    ];

    transactionsSheet.appendRow(transactionRow);

    return { success: true, message: `Added ${stockData.shares} shares of ${stockData.symbol}` };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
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
    let totalValue = 0;

    holdings.forEach(holding => {
      const sector = holding[8] || 'Unknown';
      const marketValue = holding[5] || 0;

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

    return { success: true, allocation: allocation };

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
 * Helper function to include HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}