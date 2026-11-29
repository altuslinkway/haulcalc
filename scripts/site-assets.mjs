// Regenerates the website's screenshots, the app icons and the share image
// from the running app, so the pictures on the site are the real product.
//
//   HAULCALC_DEMO=1 npm run build && HAULCALC_DEMO=1 npx next start -p 3123
//   node scripts/site-assets.mjs http://localhost:3123
//
// Needs Playwright (not a project dependency): `npm i -D playwright`, or point
// NODE_PATH at a global install. Run it again whenever a screen changes.

import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const BLUE = "#0e4da4";
const BLUE_LIGHT = "#b7cbe8";

// Demo mode ignores the picture, so any image will do.
const PHOTO = {
  name: "photo.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
};

mkdirSync("public/shots", { recursive: true });
const browser = await chromium.launch();

// ---- Screenshots, at phone size ----
const phone = await browser.newContext({
  viewport: { width: 390, height: 780 },
  deviceScaleFactor: 2,
  permissions: ["clipboard-read", "clipboard-write"],
});
// A returning owner: no first-run prompt in the pictures.
await phone.addInitScript(() => window.localStorage.setItem("haulcalc.pricesConfirmed", "1"));
const app = await phone.newPage();
const settle = () => app.waitForTimeout(400);
const hideDemoTag = () =>
  app.evaluate(() => {
    for (const el of document.querySelectorAll("span")) if (el.textContent === "Demo data") el.remove();
  });
const scrollTo = (text, offset) =>
  app.evaluate(
    ([t, o]) => {
      const el = [...document.querySelectorAll("h1, h2, p, span")].find((e) => e.textContent?.trim().startsWith(t));
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - o);
    },
    [text, offset],
  );

// Quick quote first, so the photo quote ends up on top of the Jobs list.
await app.goto(`${base}/quote`);
await app.getByRole("radio", { name: "Quick quote" }).click();
await app.getByRole("radio", { name: /^1\/2/ }).click();
await app.getByRole("button", { name: "More TV" }).click();
await app.getByLabel("Name", { exact: true }).fill("Marcus");
await scrollTo("How much junk?", 24);
await settle();
await app.screenshot({ path: "public/shots/quick.png" });
await app.getByRole("button", { name: "Copy the message" }).click();

await app.getByRole("button", { name: "Start a new quote" }).click();
await app.getByRole("radio", { name: "From photos" }).click();
await app.setInputFiles("input[type=file]", PHOTO);
await app.waitForSelector('img[alt="Customer photo 1"]');
await app.getByLabel("Name", { exact: true }).fill("Dana");
await app.getByLabel("Phone").fill("(555) 201-4477");
await app.getByLabel("Miles away").fill("30");
await app.getByRole("button", { name: "Price this job" }).click();
await app.waitForSelector("text=In the photos", { timeout: 60_000 });
await hideDemoTag();
await scrollTo("Quote for Dana", 40);
await settle();
await app.screenshot({ path: "public/shots/quote.png" });
await app.getByRole("button", { name: "Copy the message" }).click();

// Jobs: one finished and paid, one booked with its day and arrival window.
await app.getByRole("link", { name: /Jobs/ }).click();
await app.waitForSelector("text=They booked");
const marcus = app.locator("li", { hasText: "Marcus" });
await marcus.getByRole("button", { name: "They booked" }).click();
await marcus.getByRole("button", { name: "Mark done" }).click();
await app.getByRole("radio", { name: "Cash" }).click();
await app.getByRole("button", { name: /^Save/ }).click();
const dana = app.locator("li", { hasText: "Dana" });
await dana.getByRole("button", { name: "They booked" }).click();
const jobDay = new Date(Date.now() + 2 * 86_400_000);
await dana
  .getByLabel("Job day")
  .fill(`${jobDay.getFullYear()}-${String(jobDay.getMonth() + 1).padStart(2, "0")}-${String(jobDay.getDate()).padStart(2, "0")}`);
await dana.getByLabel("Arrival window").fill("1 to 3 pm");
await app.locator("h1").first().click();
await scrollTo("Jobs", 20);
await settle();
await app.screenshot({ path: "public/shots/jobs.png" });

// ---- Icons: the load-gauge mark ----
const mark = (radius) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" style="display:block;width:100vw;height:100vh">` +
  `<rect width="32" height="32" rx="${radius}" fill="${BLUE_LIGHT}"/>` +
  `<path d="M0 12h32v${20 - radius}a${radius} ${radius} 0 0 1-${radius} ${radius}H${radius}a${radius} ${radius} 0 0 1-${radius}-${radius}z" fill="${BLUE}"/>` +
  `<path d="M20 7.2h8v1.6h-8z" fill="${BLUE}"/><path d="M20 15.2h8v1.6h-8zM20 23.2h8v1.6h-8z" fill="#fff"/></svg>`;

async function icon(path, size, radius) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:transparent">${mark(radius)}</body>`);
  await page.screenshot({ path, omitBackground: true });
  await page.close();
}
await icon("public/icon-192.png", 192, 6);
await icon("public/icon-512.png", 512, 6);
// Square, edge to edge: phones cut these to their own shape.
await icon("public/icon-maskable.png", 512, 0);
await icon("src/app/apple-icon.png", 180, 0);

// ---- Share image, drawn on a page of the site so it uses the site's fonts ----
const share = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await share.goto(`${base}/`);
await share.evaluate(
  ([blue]) => {
    document.body.innerHTML = `
      <div style="width:1200px;height:630px;box-sizing:border-box;padding:60px 72px;background:${blue};color:#fff;display:flex;flex-direction:column;justify-content:space-between;font-family:var(--font-barlow-condensed)">
        <div style="display:flex;align-items:center;gap:18px;font-size:46px;font-weight:800">
          <svg viewBox="0 0 32 32" width="52" height="52"><rect width="32" height="32" rx="6" fill="#fff" fill-opacity="0.45"/><path d="M0 12h32v14a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z" fill="#fff"/><path d="M20 7.2h8v1.6h-8z" fill="#fff"/><path d="M20 15.2h8v1.6h-8zM20 23.2h8v1.6h-8z" fill="${blue}"/></svg>
          HaulCalc
        </div>
        <div style="font-size:92px;line-height:0.98;font-weight:800;letter-spacing:-0.02em">Price junk jobs from the photos customers text you</div>
        <div style="font-family:var(--font-barlow);font-size:32px;font-weight:500">A free calculator for junk haulers</div>
      </div>`;
  },
  [BLUE],
);
await share.evaluate(() => document.fonts.ready);
await share.waitForTimeout(500);
await share.screenshot({ path: "src/app/opengraph-image.png" });

await browser.close();
console.log("Wrote public/shots/*.png, the app icons and the share image.");
