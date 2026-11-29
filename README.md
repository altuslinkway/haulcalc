# HaulCalc

Quote junk removal jobs from customer photos in seconds. Built for independent haulers: the customer texts you pictures, you drop them into HaulCalc on your phone, and you get a price from **your** rates plus a message you can text right back.

## How it works

1. **Ask for the right photos.** The quote screen has a ready-made text asking the customer for wide shots with something for scale, close-ups of heavy items, the path to the truck, and your standard questions (other rooms, stairs, parking, what's in the boxes).
2. **The AI lists the job; it doesn't set the price.** Claude looks at the photos and returns one line per item or pile: how many, how much trailer space, and how heavy. It tags items on your flat-rate list, flags anything you won't take, and suggests questions for the customer.
3. **You fix it in a tap.** The 1/4, 1/2, 3/4 and Full buttons set the load to exactly that size and price it at exactly your price for it (no range on top, and shared learning records your size as the right answer). Any item can be removed, recounted, or switched between the load and a flat-rate item.
4. **Your rates set the price.** Plain code (`src/lib/pricing/engine.ts`) prices it from a few numbers:
   - **Four load prices** (1/4, 1/2, 3/4, full trailer). Sizes in between are priced in between, starting from your **minimum charge**, so a 3/8 load lands halfway between the 1/4 and 1/2 prices. Bigger than one trailer is full loads plus the rest. A bigger load never costs less, even if prices are typed out of order.
   - **Flat-rate items**, as many as you like ($50 for a TV, $170 for a fridge). Charged their price on top of the load; their space counts toward trips but is never billed twice.
   - **Extras:** travel past your free miles, stairs per flight, and a per-ton charge for loads heavier than normal junk (concrete, dirt, shingles), never less than twice your dump fee.
   - **Curbside pickup:** one switch on the quote takes your curbside discount (25% to start) off the load and items, and drops stairs.
   - **Other charges:** one-off lines typed in on the quote (same-day, a long carry, taking something apart). They're added in full, after any curbside discount.
   - **Sales tax,** if you set a rate under My rates. It sits on top of the price: quotes say "plus 7% sales tax", and it's left out of what you'd keep. Off by default, since most states don't tax hauling.
   - **A range, not a guess.** It spreads around what's visible by how sure the AI is, leaves 10% room for what the photos don't show (20% for multi-room jobs or unclear photos), and applies any learned correction. The owner doesn't set any of this.
   - Never below the **minimum charge**; otherwise rounded to $5.
5. **What you'd keep.** Dump fees by weight, gas for the drive and dump run, and helper pay come out of the price, with a heads-up when costs eat most of it.
6. **Send it.** Text it straight to the customer's number (or copy it), and it's saved under **Jobs**. The text ends with what customers ask next: how to pay you, how long the quote is good for (14 days to start), your own line (say, "Licensed and insured") and, if you fill it in, when you can come. All of it is set under My rates → On every quote.
7. **It gets smarter with every job** (see below).

**No photos? Quick quote.** On the phone with a customer, tap the load size (items only, 1/8 up to Full, or several full loads), add flat-rate items and stairs, and the price is ready to text. Same pricing engine, one price, no AI.

**Discounts.** Any quote can take an optional discount (say 10% for a repeat customer); the text shows "(10% off)" and Jobs records the discounted price.

## Jobs and money

Built for weekend haulers, not a CRM: each sent quote is a card that moves **Quoted → Booked → Done** (or "Didn't book").

- **Quoted:** the card keeps the text you sent, counts the days with no answer, and writes a follow-up text with the quoted price.
- **They booked:** optionally set the job day and arrival window, send a reminder text with both, and an "on our way" text when you leave. Booked jobs show as a badge on the Jobs tab until they're marked done.
- **Change the price:** at the door, confirm the final price or tap what's been added (your flat-rate items, or anything typed in). It writes the "your total comes to $X, OK to go ahead?" text and updates the job, so extras get a yes before they're loaded.
- **Mark done:** what you charged, how you were paid (cash, Venmo, card, not yet), the dump fee if you have the ticket, and for photo quotes how big the job really was (that rating feeds the learning below).
- **The month at a glance:** money made, what you kept after dump fees, gas and helper pay, dump fees, and what's booked and coming up. Step back through earlier months.
- **Thank-you text:** one tap sends thanks, the total, your payment info and your Google review link (both set under My rates).
- **Backup:** everything lives on the phone, so My rates can save a backup file and restore it on another phone.

## How estimates improve over time

The AI model itself isn't retrained. What improves is what HaulCalc tells it and how HaulCalc corrects its numbers.

**From your own quotes** (`src/lib/pricing/ownLearning.ts`). Under every photo quote is "Would you charge something else?": type your price and a short reason. Each sent quote records two lessons, kept apart so neither distorts the other:

- **Price:** your price against the calculator's for the job as sized ($2,500 against $2,000 is +25%). After three photo quotes, new quotes carry the middle of your last ten as a "Your usual adjustment" line.
- **Size:** if you tapped a load size or edited the items, how much bigger or smaller you made the load than the AI did. Later loads are sized that way, on top of what all owners have taught it. A finished job's "bigger" or "smaller" rating moves that job's size lesson too.
- **Your reasons** ("heavier than it looks", "tight stairs") stay on your phone and are sent to the AI with your next photos, so it sizes with them in mind.

Sending a quote as it stands confirms what's been learned; changing it again moves it. A size you pick yourself is always priced at exactly your rate card. All of this lives on the phone, needs no database, and can be switched off under My rates → More settings → Getting smarter.

**From every owner:**

- **Corrections when quoting.** Every line the AI returns is tagged with an item type from a fixed list (`src/lib/pricing/categories.ts`). When an owner changes a size and sends the quote, the AI's guess and the owner's number are recorded side by side.
- **One tap after the job.** On the Jobs page, each sent quote asks "How did the job compare to the estimate?" (much smaller … much bigger).
- **Pooling across owners** (`src/lib/learning/`). Feedback goes to a shared Postgres table. It's aggregated as the median of each owner's median, so one careless or malicious account can't drag the numbers. Nothing is used until at least 3 different owners agree. Each owner's vote uses their latest jobs, so corrections keep up as the AI's guesses improve. Ratings are read against the quote the owner actually saw, so an applied correction doesn't undo itself.
- **Feeding it back:**
  - Learned item sizes (e.g. "sectional: about 4.2 yd³ each, confirmed by 9 owners") are added to the AI's instructions on every quote.
  - A whole-job correction for each kind of job (single items, one room, multi-room cleanouts) adjusts the price range. Quotes show it ("+8% learned from all owners' past jobs").
- **Privacy.** Only item types, sizes, weights and ratings are shared. Never photos, descriptions, names, addresses or prices. Owners can switch sharing off, or stop using shared learning, under My rates → Getting smarter.

To turn shared learning on, set `DATABASE_URL` to any Postgres database (on Vercel: Storage → create a Postgres/Neon database, and it sets the variable for you). The table is created automatically. Without it, everything still works and learning stays on each device.

Defaults come from market research on US independents. See [`reports/Junk removal cost drivers.md`](reports/Junk%20removal%20cost%20drivers.md), with the underlying notes in `research_notes/`. Everything is editable under **My rates**: owners type in their four load prices, minimum and flat-rate items, or **upload a photo of their rate card** to fill them in. Sizes a card doesn't list are filled in from the ones it does.

## Running it

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
npm run dev                  # website at http://localhost:3000, the app at /quote
```

No API key yet? `npm run demo` runs the full app with sample AI answers.

On a phone, open `/quote` and use "Add to Home Screen". It opens straight into the app.

```bash
npm test          # pricing engine, estimate edits, learning (incl. real Postgres via PGlite), AI mapping, rate card import, usage limits
npm run typecheck
npm run lint
```

## Before you launch

A short checklist for putting this in front of the public:

1. **Set the environment variables** on your host (see `.env.example`): `ANTHROPIC_API_KEY`, `DATABASE_URL` (shared learning and reliable usage limits), and `NEXT_PUBLIC_CONTACT_EMAIL` (shown on the privacy and terms pages and as "Send feedback"). Make sure `HAULCALC_DEMO` is not set in production.
2. **Read the privacy and terms pages** (`src/app/(marketing)/privacy`, `terms`). They describe what the code does today in plain language; have someone qualified review them for where you operate.
3. **Try real jobs.** Run 15 to 20 real sets of customer photos through it and compare with what you'd have quoted. Nothing here replaces that.
4. **Watch the cost.** Each photo quote is one AI call. The daily limits below cap the bill; `HAULCALC_MODEL` and `HAULCALC_EFFORT` trade accuracy for cost.
5. **Keep dependencies patched.** `npm audit` should report no known vulnerabilities before each deploy.

## Connecting the database (Supabase)

Shared learning and the daily usage limits need a Postgres database. Any provider works; for Supabase:

1. In the Supabase dashboard, open your project and click **Connect**. Copy the **Transaction pooler** connection string (port 6543) and put your database password in it.
2. In Vercel, open the project's **Settings → Environment Variables** and add it as `DATABASE_URL` for Production. Add `ANTHROPIC_API_KEY` and `NEXT_PUBLIC_CONTACT_EMAIL` the same way if they aren't there yet.
3. Redeploy, then open `/status` on your site. It checks the AI key, the database and the contact address on the live server and says what's missing.

There's nothing to set up in the database: the two tables (`haulcalc_feedback`, `haulcalc_usage`) are created on first use. Both have row level security switched on with no policies, so they can't be read through Supabase's public API; only this server's own connection can use them.

## The look

White pages, an ink rule above each section, one work blue (`--color-accent` in `src/app/globals.css`), one corner radius, Barlow type. Shared class names live in `src/components/styles.ts`; the form controls in `src/components/ui.tsx`. The website's screenshots, the app icons and the share image are generated from the running app with `scripts/site-assets.mjs`; run it again when a screen changes.

## Usage limits

There's no login, so the two routes that call the AI have daily limits to keep strangers from running up your Anthropic bill: 20 photo quotes per phone and 60 per IP address, 5 rate card imports per phone and 15 per IP address, and 1,500 of both together across everyone. Limits are per day and reset at midnight UTC. Change them with `HAULCALC_LIMIT_DEVICE_PER_DAY`, `HAULCALC_LIMIT_IP_PER_DAY` (rate card imports get a quarter of each, rounded up) and `HAULCALC_LIMIT_GLOBAL_PER_DAY`; 0 turns a limit off. With `DATABASE_URL` set the counters live in Postgres and every server instance shares them. Without it each server instance keeps its own count in memory, so the limits are only best-effort. Counters are keyed by a daily hash of the IP and device id, never the raw values, and are deleted after two days. Quick quote is never limited because it doesn't call the AI.

## Project layout

| Path | What's there |
| --- | --- |
| `src/lib/pricing/` | Data model, default rates, pricing engine, estimate edits, quick quotes, customer messages, rate-card import, calibration. No AI and no UI, fully unit-tested. |
| `src/lib/jobs/` | Job statuses, the monthly money summary, and backup files. |
| `src/lib/ai/` | Claude prompts, structured-output schemas, API calls, demo data. |
| `src/lib/learning/` | Shared learning: feedback store (Postgres or a local file), aggregation across owners. |
| `src/lib/usage/` | Daily usage limits for the AI routes: counters in Postgres or memory. |
| `src/lib/client/` | Browser storage for settings and jobs, photo resizing, sending feedback. |
| `src/app/api/analyze` | Photos → itemized job estimate. |
| `src/app/api/rate-card` | Rate card photos → rates for the owner to review. |
| `src/app/api/feedback`, `src/app/api/learning` | Owners' corrections in; what's been learned out. |
| `src/app/(marketing)/` | The public website: `/`, `/privacy`, `/terms`. |
| `src/app/(app)/` | The app: `/quote`, `/jobs`, `/settings`, with the bottom tab bar. |
| `src/components/` | Quote screen and item editor, Jobs, My rates, app shell, website header and footer, shared UI. |
| `scripts/site-assets.mjs` | Regenerates the website screenshots, app icons and share image. |

The AI model defaults to Claude Opus 5.5 at medium effort (`HAULCALC_MODEL`, `HAULCALC_EFFORT` to change). Requests opt into Anthropic's server-side fallback, so a rare safety decline retries on another model instead of failing.

## Current limits / next steps

- **Settings and jobs are stored in the browser** (one owner, one device, with a backup file to move phones). Accounts come next, so rates and job history sync on their own.
- **No login yet.** Anyone with the site's link can run photo analyses on your API key (up to the daily usage limits above) and send feedback. The one-vote-per-device math limits how much a bad actor can skew learning. Accounts are the real fix if usage grows.
- **No analytics.** There's nothing telling you how many people use it. Adding a privacy-friendly counter means updating the privacy page too.
- **Photos aren't kept**, so learning works from numbers only. Storing photos (with owner consent) would allow showing the AI similar past jobs as examples, and an accuracy test set for every prompt change.
- **Customer upload link.** Let customers upload photos directly from a link the owner texts them, instead of forwarding pictures.
- **Fixed behind the scenes:** the range spread, the room left for unseen items, loading time per trailer and dump-run time are set in `engine.ts` from the research, so owners don't have to think about them. Owners' logged jobs could tune them later.
- Deploying to Vercel works out of the box. Photos are shrunk on the phone before upload to stay under request size limits.
