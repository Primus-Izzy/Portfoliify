# Portfoliify

Track your stock and crypto portfolio in Google Sheets: live prices from Google Finance, cost basis per lot, sales costed FIFO, LIFO or HIFO, realised and unrealised gain, sector allocation and dividend income in one sidebar.

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy) · **Repository:** https://github.com/Primus-Izzy/Portfoliify · **Website:** https://primus-izzy.github.io/Portfoliify/

## Features

- **Setup Portfolio**: creates the *Portfolio*, *Transactions*, *Dividends*, *Cost Basis Lots*, *Realised Gains* and *Analysis* sheets that are missing, with headers, formats and a few rows marked "example" (holdings, purchases, matching lots, one dividend). Setup never changes or erases a sheet that exists: running it again only adds what is missing.
- **Live prices**: each holding's Current Price is a `GOOGLEFINANCE` formula that reads the symbol in column A, so editing a symbol updates its price. Market Value and Gain/Loss are formulas too and stay empty (instead of showing errors) while a price is unavailable. Crypto codes such as BTC are priced as a currency pair against your display currency.
- **Dashboard**: total portfolio value, total gain/loss, return on cost, number of holdings and dividend income. Holdings without a price, or with unreadable shares or cost, are left out of the totals and named, so they cannot silently distort the numbers.
- **Holdings**: every holding with its price, units, average cost, market value and gain/loss.
- **Add Stock**: record a purchase with symbol, units, price, fees, asset type, sector, purchase date and notes. A new symbol gets its own row (the company name is looked up if you leave it empty); buying more of a holding updates its units and its average cost, fees included. Every purchase is its own **lot** in *Cost Basis Lots* and a BUY in *Transactions*.
- **Lots and sales**: the *Lots* tab lists the lots per symbol. **Record sale** costs a sale against the lots chosen by FIFO (oldest first), LIFO (newest first) or HIFO (highest cost first), splits the sale fee across the lots, writes one row per lot to *Realised Gains*, adds a SELL to *Transactions* and updates the holding. Holdings you typed straight into the *Portfolio* sheet get an "opening balance" lot, so nothing is lost. **Build lots from transactions** creates lots from BUY rows you already have (rows that already have a lot are skipped).
- **Analysis**: market value and allocation per sector, realised and unrealised gain with dividend yield on cost per symbol, and dividend income (all time and last 12 months) with the latest dividends. The *Analysis* sheet shows the same totals as formulas, including a sector table.
- **Currency**: pick the display currency (fiat and major crypto) with **Set currency** or on the dashboard. Money columns are re-formatted and crypto prices re-quoted; amounts you entered are not converted.
- **Update Prices**: checks every holding, fills in price and value formulas that are missing (it never replaces a price you typed yourself), records the time in Last Updated and lists symbols without a price.
- **Help** dialog with step-by-step instructions.

Dates are saved and compared in the spreadsheet's time zone (File > Settings).

## Your sheets

| Sheet | What it holds |
|---|---|
| Portfolio | One row per holding: Symbol, Company Name, Shares, Avg Cost Basis (per unit, fees included), Current Price, Market Value, Gain/Loss (in your currency), Gain/Loss %, Sector, Last Updated. Keep the columns in this order to add new stocks: the formulas rely on it. |
| Transactions | Your purchases and sales (Date, Type, Symbol, Shares, Price, Total Value, Fees, Notes). |
| Cost Basis Lots | One row per purchase: Lot ID, Symbol, Purchase Date, Shares, Price per Share, Fees, Cost Basis, Remaining Shares, Status, Notes. |
| Realised Gains | One row per lot used by a sale, so a realised gain can be traced back to its lots. |
| Dividends | Date, Symbol, Dividend Per Share, Shares Owned, Total Dividend, Yield %, Notes. |
| Analysis | Formulas: total value, total invested, gain/loss, return, dividend income, number of holdings, and value and allocation per sector. |

Symbols are the ones Google Finance uses, for example `AAPL`, `BRK.B`, or with the exchange `NASDAQ:GOOG` or `LON:VOD`; crypto uses its code, for example `BTC`.

## Install

**Google Workspace Marketplace:** coming soon.

### Try it from source

**(a) Without any tools**

1. Create a new Google Sheets spreadsheet.
2. Open **Extensions > Apps Script**.
3. For each file in [`src/`](src/), create a file with the same name in the Apps Script editor and paste its contents: `Code.gs` and `Currency.gs` (script files; enter the name without `.gs`), and `sidebar.html` and `help.html` (HTML files; enter the name without `.html`).
4. Open **Project Settings**, tick **Show "appsscript.json" manifest file in editor**, then replace the contents of `appsscript.json` with [`src/appsscript.json`](src/appsscript.json).
5. Save, then reload the spreadsheet. The Portfoliify menu appears under **Extensions**.

**(b) With clasp**

```bash
npm install
npm run deploy -- login     # sign in to Google once
npm run deploy -- setup     # creates the Apps Script project and .clasp.json
npm run deploy -- push      # uploads src/
```

Then, in the Apps Script editor (`npm run deploy -- open`), choose **Deploy > Test deployments > Install** and open a spreadsheet to try it.

## Usage

1. **Extensions > Portfoliify > Setup Portfolio** (or **Set up portfolio** in the sidebar). The sheets are created with example rows; delete the rows marked "example" when you add your own. Choose your currency with **Extensions > Portfoliify > Set currency**.
2. **Extensions > Portfoliify > Open Portfolio Dashboard** opens the sidebar.
3. **Add Stock** tab (or **Extensions > Portfoliify > Add Stock**): enter the symbol, units, price, fees, sector and purchase date, then **Add to Portfolio**.
4. **Dashboard** tab: your total value, gain/loss and return on cost. Click **Update Prices** to check the prices and see which symbols have none.
5. **Holdings** tab: each holding's price, value and gain/loss. Click **Refresh** after editing the sheets.
6. **Lots** tab: your lots per symbol; **Record sale** to cost a sale (FIFO, LIFO or HIFO); **Build lots from transactions** if you already have BUY rows.
7. **Analysis** tab: sector allocation, realised and unrealised gain with yield on cost, and dividend income. Record dividends in the *Dividends* sheet.
8. **Extensions > Portfoliify > Help** explains every step.

## Permissions

| Scope | Why |
|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | Create the Portfoliify sheets and read and update your holdings, transactions, lots and dividends in the spreadsheet where you use the add-on. It cannot open any other spreadsheet. |
| `https://www.googleapis.com/auth/script.container.ui` | Show the Portfoliify menu, the sidebar, the Help dialog and messages inside Google Sheets. |

## Privacy

Portfoliify works only with the spreadsheet you use it in, and all portfolio data stays in that spreadsheet in your Google account. Prices and exchange rates come from the `GOOGLEFINANCE` function that Google Sheets itself calculates; the add-on does not call any external service and does not collect, send or share any data. The display currency and the lot counter are stored in the spreadsheet's document properties.

## Development

```bash
npm install
npm test          # static checks, runtime smoke tests and unit tests (node:test)
npm run test:ui   # renders the sidebar and Help dialog in headless Chromium (needs: npx playwright install chromium)
npm run check     # readable static-check report
```

Layout:

- `src/` - the add-on: `Code.gs` (server), `Currency.gs` (currencies and formats), `sidebar.html`, `help.html`, `appsscript.json`
- `test/` - unit tests (`portfoliify.test.mjs`) plus the generic static and smoke tests
- `test-ui/` - browser tests for the sidebar and dialog (`portfoliify-flows.test.mjs`)
- `tools/` - static checker, Apps Script mock runtime, UI harness and clasp deploy helper
- `specs/` - original design notes (they describe a much larger product than this add-on implements)

See [TESTING.md](TESTING.md) for the test report and [CHANGELOG.md](CHANGELOG.md) for changes.

## Contributing

Issues and pull requests are welcome on GitHub: https://github.com/Primus-Izzy/Portfoliify. Please run `npm test` and `npm run test:ui` before opening a pull request.

## License

MIT. See [LICENSE](LICENSE).
