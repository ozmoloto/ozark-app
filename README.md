# Lake of the Ozarks trip planner

A guest describes a day or weekend at Lake of the Ozarks — by typing or by voice — and the app builds a day-by-day plan from real public listings, plus an itemized list of those stops. Requesting the plan is a test. Nothing is booked, sent, or charged.

It is a static [Progressive Web App](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps): one codebase, installable on iPhone, Android, and desktop. The live site is [https://ozmoloto.github.io/ozark-app/](https://ozmoloto.github.io/ozark-app/). This branch replaces the sample catalog. The live URL keeps serving the previous build until this change is merged.

![Saturday and Sunday plan for a June bachelorette weekend](docs/planner-itinerary.png)

![Itemized list with one published boat price and three quotes](docs/planner-cart.png)

![Demo request confirmation, with nothing sent or charged](docs/demo-checkout.png)

![The same plan on a phone-width screen](docs/mobile-cart.png)

## Run it

Requires Node 20 or newer.

```bash
npm install
npm start
```

`npm start` builds the site at `/` (`prestart` runs `build:host`), loads the hub files and `src/data/offerings.json` into Postgres when `DATABASE_URL` is set, or into a local database file the first time, then serves the API and that site on port 8787. `npm run dev` still runs Vite and proxies `/v1` to port 8787.

Grok hosting builds this repo with `npm run build`. That command sets `VITE_BASE=/` and `NITRO=1`. Nitro is how a Vite app gets server routes on that host: `/v1` and `/admin` live in `host/routes` and run as server functions, and the page is built at `/`. `npm run build:pages` is the GitHub Pages bundle at `/ozark-app/`, and that site still plans in the browser. `npm start` still uses the local Node server.

Set `VITE_API_BASE` to an absolute `http` or `https` URL when the page should call that API. The GitHub Pages build does not set it, so that site plans in the browser from the bundled hub files and does not call `/v1`. A same-origin server, the `npm start` build, still posts to its own `/v1/plan`.

`GET /v1/health`, `GET /v1/version`, and `GET /v1/catalog` are public. `POST /v1/plan` is public too. It takes `text` or `request`, plus an optional `party` and `dates`, and does not use a guest token. `GET /admin/export` and `POST /admin/import` need `Authorization: Bearer` plus the `ADMIN_TOKEN` secret. That value is not in the repo and is not in the client. Locally, the server writes a random token to `data/.admin-token` when `ADMIN_TOKEN` is unset.

On Grok hosting, set `ADMIN_TOKEN` in the Apps dashboard before the export route will return data. Until that secret is set, `GET /admin/export` and `POST /admin/import` answer 401. The nightly database copy calls `GET /admin/export` with that token. `cursor-app.json` names `ADMIN_TOKEN` as a required secret and asks hosting for Postgres.

```bash
npm run dev
```

Open [http://localhost:5173/ozark-app/](http://localhost:5173/ozark-app/). The `/ozark-app/` base path matches the GitHub Pages project URL, so local, preview, and production use the same paths.

```bash
npm test
npm run build
npm run preview
```

Preview serves the production build at [http://localhost:4173/ozark-app/](http://localhost:4173/ozark-app/). `npm run build` writes a static `dist/` folder (HTML, CSS, JS, manifest, and a service worker). Any static host can serve that folder as long as the site is mounted at `/ozark-app/`. To mount it at the domain root instead, change `base` in `vite.config.ts` and rebuild.

## Install it as an app

The production build includes a web app manifest, icons, and a service worker. Use a production build (`npm run preview` or the GitHub Pages URL). The dev server does not register the service worker.

- **Desktop Chrome or Edge:** use the install icon in the address bar. When the browser fires the install prompt, the page also shows an Install app button.
- **Android Chrome:** open the browser menu and choose Install app (wording varies by version).
- **iPhone or iPad:** open the site in Safari, tap Share, then Add to Home Screen. Voice input depends on that iOS version’s Web Speech support; typing works either way.

After the first load, the service worker caches the app shell so the installed app can open offline. Planning uses the catalog shipped with the app, so a built plan does not need a network. The demo request also stays on the device.

The page document is loaded from the network when the phone is online, and the cached copy is used only if that request fails. When a new service worker takes over, the open page reloads once. If a second update arrives in the same visit, the page shows **New version, tap to update**.

A request that does not name a month is planned for December 2026, the month the catalog was checked, and the plan says so. Summer-only stops are marked off-season, and an open stop is chosen when the request did not name a closed one.

## Listings

`src/data/offerings.json` holds the catalog. `demo` is `false`. Every row has a name, category, town or area, a lake mile marker when a source published one, a short description, a `sourceUrl`, and `verifiedOn` of `2026-12-06`. The app refuses to boot if those checks fail, if a row still looks like a placeholder, or if a price is present without a source URL.

Prices are copied only when the source page published a number. A missing price is `null`. The list then says “Quote needed” and “Price: check with business,” with a link to the source. A starting rate is labeled “From” and still counts in the known-price total. A free published admission is `$0`, which is a known price. Extra charges the page called out separately (gas, mileage) stay in a note and are not added into the total.

No phone numbers, email addresses, or street addresses are stored.

### Where the rows came from

Checked on December 6, 2026, from public pages:

- Operator sites (resorts, restaurants, boat rental pages, caves, parks, the Pink Patrol fleet page).
- [Lake of the Ozarks CVB](https://funlake.com/) business cards and the Hot Summer Nights blog post, used when the card or post named the business.
- [lozgas.com](https://www.lozgas.com/) for marina names and mile markers. The fuel dollar amounts on that page were marked stale, so they are not stored as prices.
- [Missouri Golf Trail pass page](https://golfingmissouri.com/trailpass/) for course names. That page’s “regular price” column was not used. Old Kinderhook’s own 2026 rate card is the golf price in the catalog. Osage National’s site says green fees are dynamic, so that course has no price.
- [Missouri State Parks](https://mostateparks.com/) for Ha Ha Tonka, Lake of the Ozarks State Park, and Ozark Caverns.

Descriptions are short paraphrases of what those pages said. A category URL on the CVB site shows a rotating subset of cards, so a business is not sourced from a category page unless the name was also on a stable page.

### Season

Many lake businesses close in winter. A row can carry `closedMonths`, a `reopenOn` date, or `winterCaution` when the page said it was closed for the season without listing months. If the request names a month, a closed or limited stop stays in the plan with an off-season note. December in a request is December 2026. January through November are the next occurrence, in 2027.

### Refresh the catalog

`scripts/reverify-listings.mjs` opens each `sourceUrl` and checks that the page still contains the business name and, when a single price is stored, that dollar amount (or the word “free” for a `$0` admission).

```bash
node scripts/reverify-listings.mjs
node scripts/reverify-listings.mjs --sample 15 --seed 20261206
```

Read the `check` lines. Update the row from the page, or delete it if the business cannot be confirmed. Set `verifiedOn` to the day you checked. The script always exits 0. It is not part of `npm test`, so a third-party outage does not fail CI.

## How a request becomes a plan

The text box submits a plain sentence. The app calls `createPlanner()` in `src/planner/keywordPlanner.ts`. That planner runs in the browser. It parses party size, nights, named days, a month, and a budget, then `src/match.ts` picks catalog rows. Specific words (“party barge”, “kayak”, “waterfront dinner”) beat a generic category word. Two activities in one sentence can both be included when they match different keywords. A party barge is a boat, not a night out.

A guys’ night (“14 rowdy guys”, “paint the town”, “booze”, “bar crawl”) is read as a night out. The party size includes “14 rowdy guys.” The plan adds one ride whose published capacity covers the group, then three to five bars in strip order, keeping a waterfront stop that is closed for the season and marking it off-season. Club GQ on the Strip and Flirt are optional 21+ stops after the bars. Cover and hours stay “quote needed” or “confirm hours” when the source page did not print them. A bachelorette weekend still picks Dog Days only.

`groupItinerary` in `src/planner/itinerary.ts` places each stop in morning, afternoon, or evening across the days the sentence named. The itemized list sits under the plan. Lines with a known price have subtotals. Lines without one say “quote needed” and are left out of the total, with the note “Total of known prices; X items need a quote.”

A party written as “2 adults and 3 kids” is five people. Ages such as “7 to 15” are read too. A stay with no published sleep count says “Confirm it sleeps 5.” A stay whose published capacity is smaller than the party is left out.

When a listing publishes age prices, each person is priced in that band. A range that crosses bands, such as kids 7 to 15 at Bridal Cave, stays a range until each child’s age is entered. The plan asks for those ages and then recomputes. A band is stored only when the source page printed it.

`src/match.ts` still exposes the older matcher seam:

```ts
interface TripMatcher {
  id: "keyword" | "grok";
  match(query: string, catalog: Offering[]): Promise<MatchLine[]>;
}
```

To swap that matcher for Grok later, run a small server you control. That server holds the xAI API key, calls the API, and returns only ids from the catalog. Point the app at it with `.env.local` (see `.env.example`):

```bash
VITE_MATCHER=grok
VITE_MATCHER_URL=https://your-server.example/match
```

The app does not use that seam today. `createPlanner()` does not read `VITE_MATCHER`. If you wire the grok matcher in, keep the key on the server. Do not put it in any `VITE_` variable. Vite inlines those into the browser bundle.

### A later live planner

`src/planner/liveAiPlanner.ts` is a stub. The app does not import it. It throws if called. It contains no API key and does not call the network.

When a live planner is wanted, run a small serverless endpoint on a host in Mark’s name. Put the xAI API key in that host’s environment, for example `XAI_API_KEY`. The endpoint accepts the guest’s sentence, calls the xAI API with live web search, and returns a plan. The static GitHub Pages site cannot hold that secret. The browser would call only the endpoint.

## Request this plan

The button is a demo. It asks for a name and email, shows a reference, and does not book, send, or charge anything. There is no card field. The confirmation says the request stayed on the device.

The seam is `createCheckoutProvider` in `src/checkout.ts`. The default mode is `demo`. A later Stripe Checkout integration is the same function with environment variables:

```bash
VITE_CHECKOUT_MODE=stripe
VITE_CHECKOUT_ENDPOINT=https://your-server.example/checkout
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
```

`VITE_STRIPE_PUBLISHABLE_KEY` is reserved for a future Stripe.js client and is unused today. The secret key stays on `VITE_CHECKOUT_ENDPOINT`. That server should create a [Stripe Checkout Session](https://docs.stripe.com/checkout/quickstart) and return `{ "url": "https://checkout.stripe.com/..." }`. The cart total it receives is the sum of known prices only. Lines with a null price contribute nothing to `totalCents`.

## GitHub Pages

`.github/workflows/pages.yml` installs, tests, and builds on pull requests and on `main`. Pushes to `main` upload `dist/` and deploy it with GitHub Actions.

To turn the live URL on, in the GitHub repo:

1. Open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Merge to `main`. The workflow publishes `https://ozmoloto.github.io/ozark-app/`.

If a deploy ran before Pages was set to GitHub Actions, open the **Actions** tab and re-run **Deploy GitHub Pages**.

## Tests

```bash
npm test
```

Vitest covers catalog shape, the June bachelorette plan (party, nights, the published barge price, and three quotes), itinerary grouping, null-price totals, and the demo request path (no network, no charge). Stripe mode is tested only against a fake endpoint.

## Layout

| Path | Role |
| --- | --- |
| `src/data/offerings.json` | Checked public listings |
| `src/catalog.ts` | Loads the catalog and rejects placeholders |
| `src/match.ts` | Keyword matcher and the unused Grok seam |
| `src/planner/keywordPlanner.ts` | Turns a sentence into a plan |
| `src/planner/itinerary.ts` | Morning, afternoon, and evening grouping |
| `src/planner/season.ts` | Off-season notes from the request month |
| `src/planner/liveAiPlanner.ts` | Unwired stub for a future xAI web-search planner |
| `src/cart.ts` | Quantity, subtotal, and known-price total |
| `src/checkout.ts` | Demo request and the Stripe seam |
| `scripts/reverify-listings.mjs` | Re-open source pages and flag name or price drift |
| `src/speech.ts` | Web Speech API, with text as the fallback |
| `src/App.tsx` | The page |
| `vite.config.ts` | Base path, PWA manifest, service worker |
| `.github/workflows/pages.yml` | GitHub Pages deploy |
