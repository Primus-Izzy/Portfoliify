# Publishing Portfoliify on the Google Workspace Marketplace

This guide takes Portfoliify from this repository to a public listing on the
[Google Workspace Marketplace](https://workspace.google.com/marketplace). Steps 1 to 3 are done once
per Google account; the rest once per add-on. Google's reference:
[Publish an add-on](https://developers.google.com/workspace/add-ons/how-tos/publish-add-on-overview),
[Configure the Marketplace SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk),
[Create a store listing](https://developers.google.com/workspace/marketplace/create-listing).

**OAuth verification needed:** yes, sensitive-scope verification (free; Google asks for a demo video and it typically takes up to about 10 days).
Check the classification Google shows for each scope on the consent screen's Data Access page; it is authoritative.

## 1. Prepare your computer (once)

1. Install [Node.js](https://nodejs.org) 22 or later and [Git](https://git-scm.com).
2. Turn on the Apps Script API for your Google account: <https://script.google.com/home/usersettings>.
3. In this folder: `npm install`, then `npm run deploy -- login` (opens a browser to sign in).

## 2. Website and domain (once for all add-ons)

The listing needs a homepage, privacy policy, terms of service and support URL. They are already
written for Portfoliify and served by GitHub Pages:

| Page | URL |
|---|---|
| Homepage | https://primus-izzy.github.io/Portfoliify/ |
| Privacy policy | https://primus-izzy.github.io/Portfoliify/privacy.html |
| Terms of service | https://primus-izzy.github.io/Portfoliify/terms.html |
| Support | https://github.com/Primus-Izzy/Portfoliify/issues |

They are published from the `Primus-Izzy.github.io` repository (Settings > Pages > Deploy from
branch `main`, folder `/`). For the OAuth consent screen, Google must see that you own the domain:
in [Google Search Console](https://search.google.com/search-console) add the URL-prefix property
`https://primus-izzy.github.io/`, choose *HTML file* verification, and put the downloaded file in `publish/site-extra/` of
the GSheet-Addons repository (the website is rebuilt from that repository each time it is published,
so a file committed straight to `Primus-Izzy.github.io` would be removed). Once the website has been
published again with the file, press Verify. One verification covers all add-ons.

## 3. Create the Apps Script project

```bash
npm run deploy -- setup
npm run deploy -- push
```

`setup` creates a standalone Apps Script project called "Portfoliify" and writes `.clasp.json`
(keep it; it is ignored by git). To try the add-on before publishing: `npm run deploy -- open`, then
in the Apps Script editor **Deploy > Test deployments > Install**, open any spreadsheet and use
**Extensions > Portfoliify**.

## 4. Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/projectcreate) create a project
   named `portfoliify`. Note its **project number** (Dashboard).
   Publishing needs this *standard* project; the default one Apps Script creates cannot be used.
2. In the Apps Script editor: **Project Settings > Google Cloud Platform (GCP) Project > Change
   project**, paste the project number, and confirm.

## 5. OAuth consent screen (Google Auth Platform)

In the Cloud console open **Google Auth Platform** (formerly *OAuth consent screen*):

- **Branding**: App name `Portfoliify` (50 characters max, must not contain "Google"); user support
  email; app logo `docs/assets/logo-120.png`; app homepage, privacy policy and terms links from the
  table above; authorized domain `primus-izzy.github.io`; developer contact email.
- **Audience**: User type **External**, then **Publish app** so the status is *In production* (an app
  left in *Testing* or set to *Internal* is a common rejection reason).
- **Data access**: add exactly these scopes (the same list as `src/appsscript.json`):

| Scope | What users see | Justification to paste |
|---|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | View and manage the spreadsheet you use the add-on in | Creates the Portfoliify sheets and reads and updates your holdings, transactions, lots and dividends in the spreadsheet where the add-on is used. It cannot access any other spreadsheet. |
| `https://www.googleapis.com/auth/script.container.ui` | Display and run third-party web content in prompts and sidebars inside Google applications | Shows the Portfoliify menu, the sidebar, the Help dialog and messages inside Google Sheets. |

- **Verification**: submit the app for verification. Record a short screen video (unlisted YouTube
  link) that shows installing Portfoliify, the consent screen with the scopes above, and each feature
  that uses them.
  You can configure the Marketplace listing while verification is pending, but cannot publish until
  it is approved.

## 6. Google Workspace Marketplace SDK

1. **APIs & Services > Library**: enable **Google Workspace Marketplace SDK**.
2. Create a version to publish:
   ```bash
   npm run deploy -- release "Portfoliify 1.1.0"
   ```
   It prints the **Script ID** and **version number**.
3. Marketplace SDK > **App Configuration**:
   - App visibility: **Public**. This choice is permanent.
   - Installation settings: Individual + Admin install.
   - App integration: **Google Workspace add-on > Editor add-on > Sheets add-on**: enter the Script
     ID and the version number.
   - OAuth scopes: the same scopes as in step 5.
   - Developer information: name, website `https://primus-izzy.github.io/Portfoliify/`, email.
4. Marketplace SDK > **Store Listing**:

| Field | Value |
|---|---|
| App name | Portfoliify |
| Short description (200 characters max) | Record purchases and dividends, cost sales by lot (FIFO, LIFO, HIFO) and see live value, gain, sector allocation and income in a sidebar. Fiat and crypto display currencies. |
| Detailed description | the `description` text in `marketplace.json` (copy below) |
| Category | Accounting & finance |
| Application icon 128x128 | `docs/assets/icon-128.png` |
| Application icon 32x32 | `docs/assets/icon-32.png` |
| Card banner 220x140 | `docs/assets/banner-220x140.png` |
| Screenshots (1280x800) | `docs/assets/screenshot-1.png`; add real screenshots from your own spreadsheets too |
| Terms of service URL | https://primus-izzy.github.io/Portfoliify/terms.html |
| Privacy policy URL | https://primus-izzy.github.io/Portfoliify/privacy.html |
| Support URL | https://github.com/Primus-Izzy/Portfoliify/issues |

Detailed description to paste:

```text
Portfoliify turns a Google Sheets spreadsheet into a portfolio tracker. One click creates a Portfolio sheet, a Transactions log, a Dividends sheet, a Cost Basis Lots sheet, a Realised Gains sheet and an Analysis sheet, with a few clearly marked example rows so you can see how it works. Setup never changes or erases a sheet that already exists.

Current prices come from Google Finance through the GOOGLEFINANCE function, so market values and gains update on their own. Each price formula reads the symbol from the sheet, and value and gain cells stay empty instead of showing errors when a symbol has no price. Crypto such as BTC is priced as a currency pair, and you choose the display currency (Nigerian naira, US dollar, pound, euro and many more, plus major crypto); changing it re-formats your figures and does not convert them.

The sidebar shows your total value, gain or loss, return on cost, holdings and dividend income. Holdings without a price are left out of the totals and named, so a typo in a symbol cannot quietly distort your numbers.

Every purchase is its own lot with its own date and price. When you sell, Portfoliify costs the sale against the lots you choose (FIFO, LIFO or HIFO), splits the fee across them, records the realised gain per lot and updates the holding. The Analysis tab shows sector allocation, realised and unrealised gain, dividend yield on cost and dividend income, all time and for the last 12 months.

Portfoliify works only in the spreadsheet you open it in. Your portfolio stays in your Google account and the add-on does not use any outside service.

Features:
- One-click setup of six sheets; setup never overwrites existing data
- Live prices from Google Finance that follow the symbol in the sheet
- Stocks, funds and crypto (priced against your display currency)
- Display currency: many fiat currencies and major crypto, with number formats
- Dashboard with total value, gain/loss, return on cost, holdings and dividend income
- Warnings for holdings without a price instead of silently wrong totals
- Every purchase is its own lot with its own date and price; fees are part of the cost
- Record sales costed by FIFO, LIFO or HIFO, with realised gain per lot
- Realised vs unrealised gain and dividend yield on cost
- Sector allocation and dividend income, all time and last 12 months
- Build lots from the BUY rows you already have
- Update Prices check that repairs missing formulas without replacing typed prices

How to use:
1. Open a spreadsheet and choose Extensions > Portfoliify > Setup Portfolio; delete the example rows when you add your own.
2. Choose Extensions > Portfoliify > Set currency if you do not want Nigerian naira.
3. Open Extensions > Portfoliify > Open Portfolio Dashboard. On the Add Stock tab enter a symbol, units, price, fees and date, then click Add to Portfolio.
4. Check your value, gain and return on the Dashboard tab and click Update Prices to see which symbols have no price.
5. On the Lots tab use Record sale to cost a sale by FIFO, LIFO or HIFO; Build lots from transactions turns BUY rows you already have into lots.
6. Record dividends in the Dividends sheet and see income, sector allocation and realised vs unrealised gain on the Analysis tab.

Portfoliify is free and open source: https://github.com/Primus-Izzy/Portfoliify
```

5. Press **Publish**. Google reviews the listing (and the OAuth verification if needed) and emails
   you the result.

## 7. Releasing updates

```bash
npm test && npm run test:ui
npm run deploy -- release "What changed"
```

Then change the version number on the Marketplace SDK **App Configuration** page and save. Do not
create a new *deployment* for updates; editor add-ons are published by version number.
