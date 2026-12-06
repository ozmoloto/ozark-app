# Lake of the Ozarks trip planner

A small demo of a real website and installable app. A guest describes a day or weekend at Lake of the Ozarks — by typing or by voice — and the app turns that into an editable cart of sample lake offerings, then a test-mode checkout.

It is a static [Progressive Web App](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps): one codebase, installable on iPhone, Android, and desktop, and hostable as a static site. The live demo, once GitHub Pages is enabled, is [https://ozmoloto.github.io/ozark-app/](https://ozmoloto.github.io/ozark-app/).

**Sample data only.** Every listing is a generic placeholder such as “Sample Party Barge Rental (demo)”. Prices are invented for the demo. They are not quotes, and the rows are not real businesses or contact details.

![Sample cart for a bachelorette weekend request](docs/planner-cart.png)

![Test-mode checkout confirmation, with no card charge](docs/demo-checkout.png)

![The same cart on a phone-width screen](docs/mobile-cart.png)

## Run it

Requires Node 20 or newer.

```bash
npm install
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

The production build includes a web app manifest, icons, and a service worker, which is what makes the site installable. Use a production build (`npm run preview` or the GitHub Pages URL). The dev server does not register the service worker.

- **Desktop Chrome or Edge:** use the install icon in the address bar. When the browser fires the install prompt, the page also shows an Install app button.
- **Android Chrome:** open the browser menu and choose Install app (wording varies by version).
- **iPhone or iPad:** open the site in Safari, tap Share, then Add to Home Screen. Voice input depends on that iOS version’s Web Speech support; typing works either way.

After the first load, the service worker caches the app shell so the installed app can open offline. Planning uses the local catalog, so a built cart does not need a network. Checkout in demo mode also stays on the device.

## How a request becomes a cart

The text box submits a plain sentence. `src/match.ts` exposes one interface:

```ts
interface TripMatcher {
  id: "keyword" | "grok";
  match(query: string, catalog: Offering[]): Promise<MatchLine[]>;
}
```

The default, `keywordTripMatcher`, is a deterministic keyword and intent matcher. It needs no API key. It looks for stay, boat, food, activity, nightlife, ride, and event language, reads a group size (“for 8”) and rough timing (“weekend”, “Saturday”, “2 nights”), and picks rows from `src/data/offerings.json`. The guest can change quantities or remove lines. Totals are integer cents (`src/cart.ts`).

To swap in Grok later, run a small server you control. That server holds the xAI API key, calls the API, and returns only ids from the catalog. Point the app at it with `.env.local` (see `.env.example`):

```bash
VITE_MATCHER=grok
VITE_MATCHER_URL=https://your-server.example/match
```

`POST` body:

```json
{
  "query": "party boat Saturday for 8",
  "offerings": [{ "id": "sample-party-barge", "name": "Sample Party Barge Rental (demo)", "category": "boat" }]
}
```

Response:

```json
{ "lines": [{ "offeringId": "sample-party-barge", "quantity": 1 }] }
```

If `VITE_MATCHER=grok` but `VITE_MATCHER_URL` is empty, the app keeps the keyword matcher. Do not put the xAI key in any `VITE_` variable. Vite inlines those into the browser bundle.

Suggested server behavior: send the query plus the catalog to `https://api.x.ai/v1/chat/completions` and ask the model to return JSON in the shape above, using only the supplied offering ids. Unknown ids and quantities outside 1–99 are dropped.

## Test-mode checkout

Demo checkout asks for a name and email, shows an order reference, and **does not charge a card**. It does not send the form anywhere. There is no card field and no payment key in this repo.

The seam is `createCheckoutProvider` in `src/checkout.ts`. The default mode is `demo`. A later Stripe Checkout integration is the same function with environment variables:

```bash
VITE_CHECKOUT_MODE=stripe
VITE_CHECKOUT_ENDPOINT=https://your-server.example/checkout
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
```

`VITE_STRIPE_PUBLISHABLE_KEY` is reserved for a future Stripe.js client and is unused today. The **secret** key stays on `VITE_CHECKOUT_ENDPOINT`. That server should create a [Stripe Checkout Session](https://docs.stripe.com/checkout/quickstart) and return:

```json
{ "url": "https://checkout.stripe.com/c/pay/cs_test_..." }
```

The browser `POST`s:

```json
{
  "lines": [{ "offeringId": "sample-party-barge", "name": "Sample Party Barge Rental (demo)", "quantity": 1, "unitPriceCents": 89000 }],
  "totalCents": 89000,
  "contact": { "name": "Ada", "email": "ada@example.com" }
}
```

The app redirects only to an `http` or `https` URL. Allow the Pages origin in that server’s CORS policy. If stripe mode is on and the endpoint is missing, checkout stops and states that no charge was attempted.

## Catalog

`src/data/offerings.json` is the whole catalog: lodging, boat rentals, dining, activities, nightlife, rides, and events. The file is marked `demo: true`, every name includes “(demo)”, and every description says the price is a placeholder. The app refuses to boot a catalog that drops those marks.

## GitHub Pages

`.github/workflows/pages.yml` installs, tests, and builds on pull requests and on `main`. Pushes to `main` upload `dist/` and deploy it with GitHub Actions.

To turn the live URL on, in the GitHub repo:

1. Open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Merge this branch to `main`. The workflow publishes `https://ozmoloto.github.io/ozark-app/`.

If a deploy ran before Pages was set to GitHub Actions, open the **Actions** tab and re-run **Deploy GitHub Pages**.

## Tests

```bash
npm test
```

Vitest covers the matcher (including the sample “bachelorette weekend…” request), cart subtotals and quantity edits, and the demo checkout path (no network, no charge). Stripe mode is tested only against a fake endpoint.

## Roadmap

- Real listings from local partners, with partner-owned prices and availability
- Real payments through the Stripe Checkout seam above
- Accounts and saved trips
- Booking confirmations back to the guest and the partner
- Store wrappers (a Trusted Web Activity or a thin native shell) if an App Store build is needed later; the PWA is the product either way

## Layout

| Path | Role |
| --- | --- |
| `src/data/offerings.json` | Sample catalog |
| `src/match.ts` | Keyword matcher and the Grok replacement seam |
| `src/cart.ts` | Quantity, subtotal, and total math |
| `src/checkout.ts` | Demo checkout and the Stripe seam |
| `src/speech.ts` | Web Speech API, with text as the fallback |
| `src/App.tsx` | The page |
| `vite.config.ts` | Base path, PWA manifest, service worker |
| `.github/workflows/pages.yml` | GitHub Pages deploy |
