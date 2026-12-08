# Changelog

## 1.1.0 - 2026-12-08

### Fixed

- **Setup Portfolio** used to clear and rebuild the sheets (after one confirmation); it now only creates the sheets that are missing and never changes or erases an existing one. The dashboard offers setup only when a sheet is missing.
- **Add Stock wrote the price and value formulas of a new holding as text** (the formula guard was applied to the formulas themselves), so new rows showed `=GOOGLEFINANCE(...)` instead of a price. The symbol is now validated (a quote or `=` is refused) and the formulas read it from column A, so editing the symbol updates the price.
- **Buying more of, or selling, a holding that the lots do not fully cover overwrote its shares and average cost** with the lots alone (for example 10 shares typed into the Portfolio sheet became 5 after buying 5 more). The shares already in the row become an opening-balance lot, and a sale is refused when the lots hold more than the row.
- The Holdings, Lots and Analysis tabs and the dividend total failed in Google Sheets because dates (`Last Updated`, lot dates, dividend dates) cannot be sent to the sidebar; everything is now plain data with dates as text in the spreadsheet's time zone. The Holdings tab also read a "Gain/Loss $" column that setup had renamed, so every gain showed 0.
- Last Updated was `=NOW()` (a date that changes on every edit); it is now a timestamp. Example rows and dates (midnight UTC in 2024, a day early west of UTC) are now labelled "example", dated relative to today in the spreadsheet's time zone and consistent with each other. The example purchases are no longer turned into real lots by "Build lots from transactions" without being marked.
- Totals mixed the cost of holdings without a price into the gain (understating it) and ignored dividend rows without a Total Dividend; the Sector Allocation section of the Analysis sheet only had headers. Gain, cost and value now use priced holdings only (the rest is named), dividends fall back to per unit x units, and the sector table is filled by a formula.
- Value and gain formulas showed `#N/A`/`#DIV/0!` without a price or cost, which also broke the Analysis sums; they now stay empty.
- **Update Prices** did not update anything but reported "Stock prices updated successfully", wrote a timestamp cell by cell into whatever column was last, and showed nothing when run from the menu. It now checks the prices, fills in missing formulas without replacing prices you typed, stamps Last Updated, lists symbols without a price and reports in the menu too.
- Purchases and sales used midnight UTC for the chosen date (a day early west of UTC), had no lock, accepted a sale dated before the lots were bought, and the lot ID repeated after LOT-9999. A sale could also write the Remaining Shares of the lots to the wrong rows when a lot row had been removed from the middle of the sheet.
- The summary failed when the Analysis sheet was missing, although it does not use it; Add Stock from the menu only showed a message; setup and currency errors were not reported from the menu; Help promised "real-time" prices (Google Finance data can be delayed by up to 20 minutes).
- Setting the currency to an unknown code reported success and silently kept the default.
- The sidebar used the browser's implicit `event` object, showed errors only in the console or for a few seconds, required a company name, and formatted dividend dates in the browser's time zone.

### Added

- Purchase date for new purchases (defaults to today), the company name looked up with Google Finance when left empty, and validation of every field with a clear message.
- Opening-balance lots for holdings typed straight into the Portfolio sheet; sales only use lots bought on or before the sale date; the average cost follows the lots that are left.
- Dividend income for the last 12 months and the latest dividends on the Analysis tab; warnings on the dashboard for holdings without a price or with unreadable shares or cost.
- A Help dialog (it also covers lots, sales and currency), "Add Stock" opening the sidebar on its tab, and a lock around purchases, sales, price checks and currency changes.
- Number formats for rows added below the formatted block; a repair of the Analysis formulas of version 1.0 (`SUM(C:C*D:D)`).
- Unit tests, browser tests and the manual checklist.

### Changed

- All figures follow the display currency chosen with **Set currency** (default Nigerian Naira, as in the owner's version); `Gain/Loss` in the Portfolio sheet is labelled with the currency code.
- Messages in the sidebar stay until the next action; the sidebar loads only what the visible tab needs.
- "Total Return" is labelled "Return on Cost" in the sheet and the gain on the dashboard is the gain of priced holdings.

### Removed

- The Setup that cleared and rebuilt the sheets after a confirmation (replaced by a setup that never erases), the always-visible "Setup Portfolio" button on the dashboard, the requirement to type a company name, and the unused `writeConversionBlock`, `exchangeRateFormula`, `include`, `confirmDestructiveSetup_` and `getUiSafe_` functions.

## 1.0.0

- Original release.
