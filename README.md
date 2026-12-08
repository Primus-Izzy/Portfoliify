# Portfoliify

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

## 1. Summary

Portfoliify is a Google Sheets add-on that helps you track and analyze your stock and crypto portfolio. It uses the built-in `GOOGLEFINANCE` function for quotes — evaluated by Sheets itself, so there is no external API and no extra OAuth scope, and prices lag the market by about 10-20 minutes.

## 2. Core Features

*   **Portfolio Dashboard:**
    *   A summary of your portfolio's performance, including total value, daily gain/loss, and overall gain/loss.
*   **Quotes for equities and crypto:**
    *   Equities are quoted by ticker; crypto is quoted as a currency pair against your display currency, so both sit in one portfolio.
*   **Cost basis per lot:**
    *   Every purchase is stored as its own lot with its own date, price and fees. A symbol bought three times keeps three cost bases.
    *   A sale is costed against the lots actually sold — FIFO, LIFO or highest-cost-first — and the realised gain is written per lot to a `Realised Gains` sheet.
    *   Portfolios that predate lot tracking can build lots from the BUY rows already in the Transactions sheet; running it twice does not duplicate.
*   **Realised vs unrealised gain:**
    *   Gain already banked is separated from gain still on paper, with dividend yield on cost per symbol. Holdings whose price has not resolved are named rather than counted as zero.
*   **Currency:**
    *   36 fiat currencies and 6 crypto denominations, chosen per spreadsheet. Switching re-formats figures and re-quotes crypto against the new currency; stored amounts are never silently converted.
*   **Portfolio Analysis:**
    *   Analyze the allocation of your portfolio by sector and industry.
    *   Track the performance of individual stocks over time.
*   **Dividend Tracker:**
    *   Track your dividend income from each stock.

## 3. Technical Stack

*   **Backend:** Google Apps Script, using the `GOOGLEFINANCE` function in the spreadsheet.
*   **Frontend:** A sidebar built with HTML Service for the portfolio dashboard and analysis tools.
*   **Data Storage:** All data will be stored in the user's Google Sheet.

## 4. Implementation Roadmap

### Phase 1: Core Portfolio Tracking (MVP)
*   Implement the core functionality of tracking a stock portfolio.
*   Create a simple dashboard that shows the current value of the portfolio.

### Phase 2: Portfolio Analysis
*   Add the portfolio analysis features, such as sector and industry allocation.

### Phase 3: Dividend Tracker
*   Implement the dividend tracker.

### Phase 4: Advanced Charting
*   Add advanced charting features, such as candlestick charts and performance charts with benchmarks.

## 5. Market and Competition

*   **Target Audience:** Individual investors who use Google Sheets to track their portfolios.
*   **Key Competitors:** There are many stock portfolio trackers available, both as standalone applications and as part of larger brokerage platforms. However, Portfoliify provides a simple and free solution that is deeply integrated with Google Sheets.
*   **Competitive Advantage:**
    *   **Deep Integration with Google Sheets:** The entire workflow is contained within Google Sheets.
    *   **Customizable:** Because it's built on top of Google Sheets, the portfolio tracker is highly customizable.
    *   **Cost-Effective:** A free alternative to paid portfolio tracking services.

## 6. Go-To-Market Strategy

*   **Positioning:** "The easiest way to track your stock portfolio in Google Sheets."
*   **Distribution:** Publish on the Google Workspace Marketplace.
*   **Content:** Create tutorials on how to use Portfoliify to build and manage a stock portfolio.

## 7. Technical Feasibility and Quotas

*   The application is technically feasible using Google Apps Script.
*   **Quotas to consider:**
    *   The `GOOGLEFINANCE` function has its own usage limits and data can be delayed.
*   **Important Considerations:**
    *   The add-on will rely on the user to input their portfolio data accurately.
    *   The user interface should be designed to be as clear and simple as possible.
