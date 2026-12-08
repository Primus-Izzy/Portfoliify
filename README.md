# Portfoliify

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

## 1. Summary

Portfoliify is a Google Sheets add-on that helps you track and analyze your stock portfolio. It uses the built-in `GOOGLEFINANCE` function to fetch real-time stock quotes and provides a suite of tools for visualizing and analyzing your portfolio's performance.

## 2. Core Features

*   **Portfolio Dashboard:**
    *   A summary of your portfolio's performance, including total value, daily gain/loss, and overall gain/loss.
*   **Real-Time Stock Quotes:**
    *   Get real-time stock quotes for any stock using the `GOOGLEFINANCE` function.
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
