# Portfoliify test report

Version 1.1.0, tested 2026-12-08. This version is built on the owner's latest Portfoliify (the August 2026 remediation: cost basis per lot, sales costed FIFO/LIFO/HIFO with a realised-gains ledger, realised vs unrealised gain and yield on cost, currency and crypto support, a confirmation before setup erases data, the corrected Analysis formula) and adds our review of the January original on top of it.

## How it was tested

| Suite | Command | Result |
|---|---|---|
| Static checks (syntax, sidebar/server wiring, menu handlers, Apps Script API typecheck, manifest scopes, XSS heuristics) | `npm run check` | 0 errors, 0 warnings |
| Static + runtime smoke + unit tests | `npm test` | 36 tests, 36 pass, 0 fail |
| Browser tests (headless Chromium, 300 px sidebar) | `npm run test:ui` | 5 tests, 5 pass, 0 fail |
| The owner's checkers, run on the final `src/` | see below | all clean |

- **Runtime smoke tests** (`test/smoke.test.mjs`) load the server code, build the menu in `AuthMode.NONE` and `FULL`, run `onInstall` and every menu item on a sample spreadsheet, alone and one after another.
- **Browser test** (`test-ui/ui.test.mjs`) opens the sidebar and Help in Chromium with `google.script.run` wired to the server code, fills the forms and clicks every button.
- **Flow tests** (`test-ui/portfoliify-flows.test.mjs`, 2 tests): (1) the sidebar offering setup on an empty spreadsheet and creating the sheets, the dashboard in the document currency with a holding that has no price (warning, totals), Update Prices, Holdings with hostile company text shown as text, Add Stock with an invalid and a valid purchase (message stays on screen, form cleared), the Lots tab with dates, a refused sale and a valid HIFO sale with its result; (2) the Add Stock menu item opening on its tab, Analysis (sector allocation, realised/unrealised gain with yield on cost, dividends) and changing the currency. The mock does not evaluate GOOGLEFINANCE, so the tests write the prices Google Sheets would show.
- **Unit tests** (`test/portfoliify.test.mjs`, 21 tests) cover:
  - Setup: six sheets, labelled examples with matching lots and relative dates, formulas reading the symbol cell, currency number formats, a second run (via the menu) that changes and erases nothing and asks nothing; the repair of version 1.0's Analysis formula;
  - purchases: a new holding (its own lot, a dated BUY in the spreadsheet's time zone, formulas stored as formulas, notes starting with `=` stored as text, company-name lookup), buying more (weighted average cost, lots untouched), shares typed into the Portfolio sheet becoming an opening-balance lot, every validation message, symbols that carry a quote or a formula refused;
  - crypto priced as a currency pair, re-quoted when the currency changes while equity formulas and typed prices stay;
  - Set currency: formats, headers, unknown code refused, the menu picker;
  - summary and holdings: unpriced and invalid holdings reported and left out of the gain, plain data with a `Last Updated` date, holdings sold completely not listed, sector allocation, dividends (per unit x units when the total is empty, newest first, last 12 months);
  - Update Prices (missing formulas filled, typed price kept, Last Updated stamped, symbols without a price listed, alert from the menu); the dashboard before setup;
  - sales: FIFO, LIFO and HIFO against three lots with the sale fee split, the realised-gain rows, Remaining/Status, the Transactions SELL and the updated average cost; every refusal changing nothing (more than held, no lots, a sale dated before the lots were bought, invalid fields, unknown method, a future date); the Portfolio row and the lots disagreeing;
  - Build lots from transactions (once, SELL rows reported, nothing duplicated), the Lots tab and gain summary as plain data, lot IDs past LOT-9999, the menu and the Help dialog.
- Screenshots of the sidebar were reviewed at 300 px.

### The owner's checkers

Run on the final `src/` laid out as `<root>/Portfoliify/`: `addon`, `wiring`, `smoke`, `ux`, `xss`, `honesty`, `callgraph`, `scopes`, `apisig`, `run` (menu, setup, a second setup answering "no"), `idtest` (lot IDs), `crud`, `formula`, `injection`, `undo`, `finance` (the lot-depletion invariants for FIFO, LIFO and HIFO), `logic`, `tz`, `locale`, `silent`, `stub`, `dead`, `blast`, `preview`. All report 0 findings, with one gap to record: **the owner's mock (`tools/gasmock.js`) has no `Utilities.parseDate`**, a documented Apps Script method this version uses to turn a chosen date into midnight in the spreadsheet's time zone. With the unmodified mock, `crud` (Add Stock) and `finance` (the three sale invariants) report "Utilities.parseDate is not a function"; with a one-line `parseDate` added to a scratch copy of the mock they report `crud`: 1 verified write, 0 problems and `finance`: 11 invariants held, 0 broken (every sale of 60 shares under FIFO, LIFO and HIFO depletes exactly the lots it should). The checkers' result on the owner's own version was clean for these two because it used `new Date(string)` (midnight UTC), which is the bug fixed below.

Where the owner's checkers and ours differ otherwise: none. Their `dead.js` finds `writeConversionBlock` unreachable in the owner's `Currency.gs`; it was removed (with `exchangeRateFormula`, which only it used).

## What the owner's version had already fixed

Of the 23 bugs in our review of the January original, the owner's version had fixed 4 completely and 5 partly; 14 were still present.

| Our bug | State in the owner's version | Decision |
|---|---|---|
| 4 `SUM(C:C*D:D)` formula | Fixed (`SUMPRODUCT` over `C2:C`, `D2:D`) | Kept; setup also repairs a version 1.0 Analysis sheet |
| 5 `#DIV/0!` return | Fixed (`IF(B3=0,0,B4/B3)`) | Kept |
| 19 `createAddonMenu('Portfoliify')` | Fixed | Kept |
| 21 unescaped HTML in the sidebar | Fixed (`escapeHtml` at every site) | Kept |
| 1 setup erased data | Partly: asks one question before rebuilding, still erases everything on "Yes" (`Code.gs:75-88, 152-158, 1425-1465`) | Replaced by a setup that never erases |
| 7 unpriced holdings counted as 0 | Partly: unpriced symbols are reported but their cost still counted, understating the gain (`Code.gs:368`) | Cost and value both leave out unpriced holdings |
| 8 sector values | Partly: numeric parsing, unpriced holdings are skipped and listed (`Code.gs:606-655`), but the result is not sorted by value and the Analysis sheet's sector section is empty | Sorted, and the Analysis sheet filled |
| 10 `addStock` | Partly: validation, case-insensitive match, fees in the lot (`Code.gs:438-526`), but no lock, UTC dates and unvalidated symbols | Completed (see below) |
| 15 Help | Partly: fine text, but "Real-time stock price tracking" (`Code.gs:63`) | Help dialog, honest about the 10-20 minute delay |

## Bugs still present in the owner's version, fixed here

Line numbers refer to the owner's files (`/home/user/gsheet/Portfoliify/`). "Reproduced" means confirmed by running the owner's code in the mock runtime.

| # | Where (owner's version) | Symptom | Fix |
|---|---|---|---|
| 2 | `Code.gs:133-135, 403-432` | Last Updated was `=NOW()`; `getPortfolioHoldings` returned the whole row including that date, so `google.script.run` delivered `null` and the Holdings tab failed (reproduced). | A timestamp value; plain data with the date as text. |
| 3 | `Code.gs:657-691` | `getDividendIncome` returned dividend rows with their `Date`: the Analysis tab and the dashboard's dividend income failed as soon as one dividend existed (reproduced). | Plain data, dates as text. |
| 6 | `Code.gs:274-322` | The Analysis sheet's Sector Allocation section only had headers. | A `QUERY` formula for value per sector and an allocation column. |
| 9 | `Code.gs:682` | Dividend totals ignored rows without a Total Dividend (income 0 instead of 10 x 0.50 = 5 in the reproduction) and added text cells. | Per unit x units when the total is empty; numbers only. |
| 11 | `Code.gs:495, 555-563` | The symbol was pasted into the formula text: a quote broke or injected into it (`A"),HYPERLINK(...` was accepted, reproduced) and editing the symbol left the old price. | Symbols are validated; the formulas read column A. |
| 12 | `Code.gs:133-135, 489-499` | Market Value and Gain/Loss formulas showed `#N/A` without a price, which made `SUM(F:F)` on the Analysis sheet an error. | `IFERROR`/`IF` formulas that stay empty. |
| 13 | `Code.gs:569-598` | **Update Prices** wrote a timestamp cell by cell into whatever column was last and reported "Stock prices updated successfully" without checking anything; nothing was shown from the menu (reproduced). | Checks the prices, fills missing formulas (typed prices kept), batch-stamps Last Updated, lists symbols without a price, reports in the menu. |
| 14 | `Code.gs:342-351` | The summary failed when the Analysis sheet was missing, although it does not use it (reproduced). | Only the Portfolio sheet is needed. |
| 16 | `Code.gs:130-136, 176-182` | Examples were unlabelled, dated `new Date('2024-01-15')` (midnight UTC: a day early west of UTC) and the example costs ignored their fees (reproduced). | Labelled "example", dated relative to today in the spreadsheet's time zone, costs include fees, matching example lots and a dividend. |
| 17 | `Code.gs:75-114` | A setup failure was returned and never shown from the menu. | The menu shows the result. |
| 18 | `Code.gs:1399-1405` | **Add Stock** in the menu only showed a message. | It opens the sidebar on the Add Stock tab. |
| 20 | `sidebar.html:624` | `showTab` used the implicit `event`. | Tabs are found by `data-tab`. |
| 22 | `sidebar.html:1084` | Dividend dates went through `new Date(...).toLocaleDateString()` in the browser's time zone. | The server sends formatted text. |
| 23 | `sidebar.html:589, 673, 683, 760-790` | Errors only went to the console or disappeared after a few seconds; a company name was required. | Messages stay until the next action; the name is optional (looked up). |

## New bugs found in the owner's version

| # | Where | Symptom | Fix |
|---|---|---|---|
| N1 | `Code.gs:489-503` | **A purchase of a new symbol wrote its price, value and gain formulas as text.** The formula guard (`sanitizeRowValues_`) was applied to the whole row including the formulas, which start with `=`, so the sheet showed `=GOOGLEFINANCE("NVDA","price")` as text and the holding never had a price (reproduced: no formulas in the new row). The new row also had no number format. | Only the user's text is guarded; the formulas are written as formulas; the row is formatted. |
| N2 | `Code.gs:476-487` | **Data loss**: buying more of a symbol whose Portfolio row had no lots (any holding typed in or from version 1.0, and any example row) replaced the row's shares and average cost with the new lot alone: 10 shares, buy 5, row shows 5 (reproduced). | The shares already in the row become an "opening balance" lot first; the new totals add to the row. |
| N3 | `Code.gs:961-975` | The same overwrite happened on a sale when the lots covered only part of the row (10 shares, 4 in lots, sell 2: the row showed 2, reproduced). | A sale is refused when the lots hold more than the row; shares not in any lot get an opening-balance lot; the row is reduced by the units sold. |
| N4 | `Code.gs:932-936` | The Remaining/Status block was written contiguously from row 2 for the lots that have a symbol, so a blank row in the middle of the Lots sheet moved every later lot's remaining shares onto the wrong row (reproduced: selling 15 of two lots left the second lot at 10 and wrote 5 into the blank row). | Written by row number across the whole range. |
| N5 | `Code.gs:869, 877-896` | A sale dated before some purchases still used those lots, and the sale date was midnight UTC with no check for the future; selling used no lock; `Remaining` could keep floating-point dust. | Only lots bought on or before the sale date are used; the date is validated in the spreadsheet's time zone; the document lock; values rounded. |
| N6 | `sidebar.html:720` | The Holdings tab read `holding['Gain/Loss $']`, but setup and Set currency rename that column to `Gain/Loss (NGN)`, so every holding showed a gain of 0. | The server reads the column whatever its currency label. |
| N7 | `Code.gs:176-186, 1026-1090` | Setup seeded unlabelled BUY transactions that **Build lots from transactions** turned into real cost-basis lots (reproduced: 0 lots after setup, 3 after the import), and the importer ignored SELL rows without saying so. | The examples are labelled and have matching example lots (so nothing is imported twice); the message reports SELL rows that were not applied. |
| N8 | `Code.gs:1272-1296`; `Currency.gs:93` | `setDocumentCurrency('XYZ')` reported success and silently kept the default (reproduced). | Unknown codes are refused with a message. |
| N9 | `Code.gs:703` | `('0000' + next).slice(-4)` wrapped at 10,000: `LOT-10000` became `LOT-0000`, a duplicate ID. | Zero padding without truncation. |
| N10 | `Code.gs:800-855` | `getCostBasisLots` returned lots with their `Date`: the Lots tab received `null`. | Plain data, dates as text. |
| N11 | `Code.gs:1042-1067` | Lot sale notes and the symbols imported from the Transactions sheet were written unprotected (`appendRow`/`setValues`), and the lot-matching key compared UTC calendar days, which differ from the spreadsheet's calendar day east of UTC. | Everything from outside is guarded; the key uses the spreadsheet's calendar day. |
| N12 | `Code.gs:1296-1360` | The currency change formatted only the rows that existed and rewrote crypto formulas by symbol list only (a typed price for BTC would have been replaced by a formula). | All rows are formatted; only formulas that quote a currency pair are re-quoted. |
| N13 | `Currency.gs:138-154` | `writeConversionBlock` and `exchangeRateFormula` were never called (their `dead` checker); `formatMoney` printed negative amounts as `₦-5.00`. | Removed; negative amounts print as `-₦5.00`. |

## Features ported from our review (not in the owner's version)

A setup that never erases, labelled and consistent examples, formulas that read the symbol cell, empty-safe value and gain formulas, the Analysis sheet's sector table, allocation and dividend formulas, repair of version 1.0's Analysis formula, Update Prices that checks and reports, the dashboard's warnings for holdings without a price or with unreadable data, dividend income for the last 12 months, purchase dates and validation, a lock around changes, plain data with dates as text, Add Stock opening its tab, a Help dialog, persistent messages, and the setup card that appears only when a sheet is missing.

## Owner's features kept

Cost basis per lot (every purchase its own lot, fees in the cost), **Record sale** with FIFO/LIFO/HIFO, the realised-gains ledger, **Build lots from transactions**, realised vs unrealised gain and dividend yield on cost, the display currency (fiat and crypto, number formats, the menu picker and the sidebar picker, `Gain/Loss (CODE)` headers), crypto holdings priced as currency pairs, the Lots tab, the default currency (NGN), and the sidebar's look.

## Removed or replaced from the owner's version

- The Setup that **cleared and rebuilt the sheets** after a "Yes" (`clearOrCreateSheet_`, `confirmDestructiveSetup_`, `getUiSafe_`): the guard asked before erasing; the replacement never erases, so there is nothing to ask. Not broken, but a way to lose a portfolio with two clicks; to start over, delete a sheet and run Setup again.
- The always-visible "Setup Portfolio" button on the dashboard (now shown only when a sheet is missing), the required company name, and the unused `writeConversionBlock`, `exchangeRateFormula` and `include`.

## Known limitations

- The mock runtime does not evaluate formulas, so the tests cannot run `GOOGLEFINANCE`, the value and gain formulas or the Analysis formulas: they check the formula text and write numeric prices where Google Sheets would show the GOOGLEFINANCE result. Check the formulas once in real Google Sheets (manual checklist).
- Prices come from Google Finance: they can be delayed by up to 20 minutes, and some symbols (funds, some exchanges, some crypto) have no data. You can type a price into Current Price for those; Update Prices never replaces it.
- All amounts are in one display currency; changing it re-formats and does not convert. Holdings priced in another currency are not converted.
- Sales are costed only against the lots in the sheet. SELL rows that already exist in Transactions are not applied by "Build lots from transactions" (the message says how many there are); stock splits, spin-offs, wash-sale rules and tax rules are not modelled.
- Adding a new stock needs the Portfolio columns in their original order (the formulas rely on it); updating an existing holding works with any order.
- A sale is refused when the Cost Basis Lots sheet holds more open shares of a symbol than the Portfolio sheet says (for example after lowering the Portfolio shares by hand to record an old sale); lower the Remaining Shares of the lots you sold first.
- The specs in `specs/` describe a much larger product (charts, benchmarks, risk metrics, alerts) that is not implemented.

## Manual checklist (real Google Sheets)

1. Install the test deployment, open a new spreadsheet: **Extensions > Portfoliify** shows Open Portfolio Dashboard, Setup Portfolio, Add Stock, Update Prices, Set currency, Build lots from transactions, Help; opening the sidebar creates nothing and offers "Set up portfolio".
2. **Setup Portfolio**: six sheets; the example holdings show live prices, market values and gains (WAVES: Total Invested and Return % on the Analysis sheet are numbers, not `#VALUE!`, and the sector table has data); the example lots match the holdings.
3. Run **Setup Portfolio** again: the message says the sheets were kept; type something into a Portfolio cell first and check it is still there.
4. Open the dashboard: totals match the Analysis sheet; the Holdings tab lists the three examples (it failed in version 1.0 and in the owner's version).
5. **Add Stock** `msft`, 2 units at the current price with a fee: the MSFT row's units and average cost update, a lot and a BUY row appear. Add a new symbol such as `nvda`: its price, value and gain cells contain **formulas** (not text), the row is formatted in your currency, and editing the symbol in column A changes the price.
6. Add a symbol Google Finance does not know (`ZZZZZZ`): its price shows `#N/A`, value and gain stay empty, and the dashboard names it; **Update Prices** lists it.
7. Type a holding straight into the Portfolio sheet (symbol, 10 units, average cost), then **Add Stock** more of it: the row has 10 + the new units and an "opening balance" lot appears.
8. **Lots > Record sale** with FIFO, then LIFO and HIFO on another symbol with several lots: the realised gain per lot appears in Realised Gains, a SELL row in Transactions, the lots' Remaining Shares drop and the holding's units and average cost follow; a sale of more than you hold is refused and changes nothing. Delete a lot row in the middle of the Lots sheet and sell again: the remaining shares stay on the right lots.
9. Add a crypto holding (`BTC`, asset type Crypto): its price is a `CURRENCY:` pair against your display currency; switch the display currency (sidebar or **Set currency**): headers, formats and the crypto price follow, other prices stay.
10. Add a dividend row with a total and one with only Dividend Per Share and Shares Owned: the Analysis tab and the Analysis sheet include both; the gain summary shows yield on cost.
11. Paste a note starting with `=HYPERLINK("http://example.com","x")` into the notes of a purchase: it stays text in Transactions and the lot (LIVE_TEST_FINDINGS: formula injection). Check that none of the add-on's actions turns a formula you typed into a value (formula preservation).
12. Change the spreadsheet time zone (File > Settings) to one west of UTC and add a purchase dated today: the date shown in Transactions and the lot is today, not yesterday.
