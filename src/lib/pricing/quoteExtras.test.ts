import { describe, expect, it } from "vitest";
import { withDefaults } from "@/lib/client/settingsStore";
import { daysBetween, normalizeJob, quotedPriceText } from "@/lib/jobs/jobs";
import { DEFAULT_DETAILS, DEFAULT_SETTINGS } from "./defaults";
import { computeQuote, taxOn } from "./engine";
import {
  buildFollowUpMessage,
  buildOnTheWayMessage,
  buildPriceChangeMessage,
  buildQuickQuoteMessage,
  buildQuoteMessage,
  buildReminderMessage,
} from "./message";
import { quickEstimate, quickSummary } from "./quick";
import type { Settings } from "./types";

// The parts of a quote beyond the load price: one-off charges, sales tax,
// what the text says about paying and timing, and the texts sent after it.

const s: Settings = structuredClone(DEFAULT_SETTINGS);
const half = quickEstimate(s, { fraction: 0.5, items: {} });

describe("other charges", () => {
  it("adds one-off charges to the price, and skips empty ones", () => {
    const details = {
      ...DEFAULT_DETAILS,
      extraCharges: [
        { label: "Same-day", amount: 75 },
        { label: "", amount: 40 },
        { label: "Nothing", amount: 0 },
      ],
    };
    const q = computeQuote(s, half, details);
    expect(q.total).toEqual({ low: 545, high: 545 });
    expect(q.lines.map((l) => l.label)).toEqual(["1/2 load", "Same-day", "Other charge"]);
  });

  it("doesn't take the curbside discount off them", () => {
    const q = computeQuote(s, half, { ...DEFAULT_DETAILS, curbside: true, extraCharges: [{ label: "Take apart shed", amount: 100 }] });
    // 25% off the 430 load is 108, leaving 322. The 100 goes on in full: 422, rounded to $5.
    expect(q.total.low).toBe(420);
    expect(q.lines.find((l) => l.label === "Curbside pickup")?.amount.low).toBe(-108);
  });

  it("can be the whole job, held to the minimum", () => {
    const q = computeQuote(s, quickEstimate(s, { fraction: 0, items: {} }), {
      ...DEFAULT_DETAILS,
      extraCharges: [{ label: "Labor only, 1 hour", amount: 60 }],
    });
    expect(q.total.low).toBe(s.minimumCharge);
    expect(q.minimumApplied).toBe(true);
  });

  it("names them in a quick quote's summary", () => {
    const pick = { fraction: 0.5, items: { tv: 1 } };
    const charges = [
      { label: "Same-day", amount: 75 },
      { label: "Take apart shed", amount: 150 },
      { label: "Skipped", amount: 0 },
    ];
    expect(quickSummary(s, pick, charges)).toBe("a 1/2 load and a TV, plus same-day and take apart shed");
    expect(quickSummary(s, { fraction: 0, items: {} }, charges.slice(0, 1))).toBe("same-day");
    expect(quickSummary(s, pick)).toBe("a 1/2 load and a TV");
  });

  it("still prices jobs saved before charges existed", () => {
    const old = { ...DEFAULT_DETAILS } as Partial<typeof DEFAULT_DETAILS>;
    delete old.extraCharges;
    delete old.availability;
    const q = computeQuote(s, half, old as typeof DEFAULT_DETAILS);
    expect(q.total.low).toBe(430);
    expect(buildQuickQuoteMessage(s, old as typeof DEFAULT_DETAILS, "a 1/2 load", 430)).toContain("Want to get on the schedule?");
  });
});

describe("sales tax", () => {
  it("is off unless the owner sets a rate", () => {
    expect(computeQuote(s, half, DEFAULT_DETAILS).tax).toBeNull();
    expect(buildQuickQuoteMessage(s, DEFAULT_DETAILS, "a 1/2 load", 430)).not.toContain("tax");
  });

  it("sits on top of the price without changing what the owner keeps", () => {
    const plain = computeQuote(s, half, DEFAULT_DETAILS);
    const taxed = computeQuote({ ...s, taxPct: 6.875 }, half, DEFAULT_DETAILS);
    expect(taxed.total).toEqual(plain.total);
    expect(taxed.keep).toEqual(plain.keep);
    expect(taxed.tax).toEqual({ pct: 6.875, amount: { low: 29.56, high: 29.56 } });
    expect(taxOn(100, 8.25)).toBe(8.25);
  });

  it("ignores a rate that can only be a typo", () => {
    expect(computeQuote({ ...s, taxPct: 80 }, half, DEFAULT_DETAILS).tax?.pct).toBe(25);
    expect(computeQuote({ ...s, taxPct: -3 }, half, DEFAULT_DETAILS).tax).toBeNull();
  });

  it("is named in the quote, so it isn't a surprise on the day", () => {
    const taxed = { ...s, taxPct: 7 };
    expect(buildQuickQuoteMessage(taxed, DEFAULT_DETAILS, "a 1/2 load", 430)).toContain(
      "your price is $430 plus 7% sales tax, including labor",
    );
    const q = computeQuote(taxed, { ...half, sizedByOwner: false }, DEFAULT_DETAILS);
    expect(buildQuoteMessage(taxed, half, DEFAULT_DETAILS, q, "single", 400, 10)).toContain("is $400 (10% off) plus 7% sales tax,");
  });
});

describe("how a quote ends", () => {
  const text = (settings: Settings, details = DEFAULT_DETAILS) => buildQuickQuoteMessage(settings, details, "a 1/2 load", 430).split("\n\n");

  it("says how long the price holds, then asks for the booking", () => {
    expect(text(s).at(-1)).toBe("This quote is good for 14 days. Want to get on the schedule?");
    expect(text({ ...s, quoteValidDays: 1 }).at(-1)).toBe("This quote is good for 1 day. Want to get on the schedule?");
    expect(text({ ...s, quoteValidDays: 0 }).at(-1)).toBe("Want to get on the schedule?");
  });

  it("adds how to pay and the owner's own line", () => {
    const mine = { ...s, paymentInfo: "cash or Venmo @joes-hauling.", quoteNote: "Licensed and insured" };
    expect(text(mine).at(-1)).toBe(
      "You pay when the job's done, with cash or Venmo @joes-hauling. This quote is good for 14 days. Licensed and insured. Want to get on the schedule?",
    );
  });

  it("offers the day the owner can come", () => {
    const last = text({ ...s, quoteValidDays: 0 }, { ...DEFAULT_DETAILS, availability: "Tuesday between 1 and 3." }).at(-1);
    expect(last).toBe("We can be there Tuesday between 1 and 3. Want that spot?");
  });

  it("keeps the promise about the on-site price in its own paragraph", () => {
    expect(text(s).at(-2)).toContain("it won't go over that unless there's more to take.");
    const q = computeQuote(s, { ...half, sizedByOwner: false, confidence: "medium" }, DEFAULT_DETAILS);
    const photo = buildQuoteMessage(s, half, DEFAULT_DETAILS, q, "range").split("\n\n");
    expect(photo.at(-2)).toContain("it won't go over the top of that range unless there's more to take.");
    expect(photo.at(-1)).toBe("This quote is good for 14 days. Want to get on the schedule?");
  });
});

describe("texts after the quote", () => {
  const joes = { ...s, businessName: "Joe's Hauling" };

  it("follows up on a quote with the price that was sent", () => {
    const msg = buildFollowUpMessage(joes, "Dana", "$705–$810");
    expect(msg).toContain("Hi Dana! This is Joe's Hauling. Do you still want that junk hauled off?");
    expect(msg).toContain("Your quote of $705–$810 still stands.");
    expect(buildFollowUpMessage({ ...s, taxPct: 7 }, "", "$430")).toContain("Hi! Do you still want");
    expect(buildFollowUpMessage({ ...s, taxPct: 7 }, "", "$430")).toContain("$430 plus 7% sales tax still stands");
  });

  it("confirms a booked job with whatever day and window are set", () => {
    expect(buildReminderMessage(joes, "Dana", "Tue, Dec 1", "1 to 3 pm.")).toContain(
      "Just confirming your junk pickup on Tue, Dec 1, 1 to 3 pm.",
    );
    expect(buildReminderMessage(s, "Dana", "Tue, Dec 1", "")).toContain("your junk pickup on Tue, Dec 1.");
    expect(buildReminderMessage(s, "Dana", null, "tomorrow morning")).toContain("your junk pickup tomorrow morning.");
    expect(buildReminderMessage(s, "", null, "")).toContain("Hi! Just confirming your junk pickup.");
    expect(buildOnTheWayMessage(joes, "Dana")).toBe("Hi Dana! This is Joe's Hauling. We're on our way to you now. See you soon!");
  });

  it("asks for a yes before loading when the price changes at the door", () => {
    expect(buildPriceChangeMessage(s, "Dana", 490, "the shed, mattress")).toBe(
      "Hi Dana! With the shed and mattress added, your total comes to $490. OK to go ahead?",
    );
    expect(buildPriceChangeMessage(s, "", 600, "couch, TV, and 2 tires.")).toContain("With couch, TV and 2 tires added,");
    expect(buildPriceChangeMessage({ ...s, taxPct: 7 }, "", 430, " ")).toBe(
      "Hi! Now that we've seen everything, your final price is $430 plus 7% sales tax. OK to go ahead?",
    );
  });
});

describe("saved settings and jobs", () => {
  it("fills in the new settings for owners who saved before they existed", () => {
    const old = withDefaults({ businessName: "Joe's", paymentInfo: "cash" });
    expect(old).toMatchObject({ quoteValidDays: 14, taxPct: 0, quoteNote: "", paymentInfo: "cash" });
    expect(withDefaults({ quoteValidDays: 0, taxPct: 8.25, quoteNote: "Insured" })).toMatchObject({
      quoteValidDays: 0,
      taxPct: 8.25,
      quoteNote: "Insured",
    });
    expect(withDefaults({ taxPct: "lots", quoteValidDays: -2 })).toMatchObject({ taxPct: 0, quoteValidDays: 14 });
  });

  it("fills in the new job fields, and keeps them once set", () => {
    const old = normalizeJob({ id: "a", createdAt: "2026-11-20T10:00:00", priceLow: 400, priceHigh: 500 })!;
    expect(old).toMatchObject({ arrival: "", message: "", followedUpAt: null, addedOnSite: "" });
    const kept = normalizeJob({ ...old, arrival: "1 to 3 pm", message: "Hi!", followedUpAt: "2026-11-23T09:00:00", addedOnSite: "the shed" })!;
    expect(kept).toMatchObject({ arrival: "1 to 3 pm", message: "Hi!", followedUpAt: "2026-11-23T09:00:00", addedOnSite: "the shed" });
  });

  it("writes the quoted price the way the customer saw it", () => {
    const j = normalizeJob({ id: "a", createdAt: "2026-11-20T10:00:00", priceLow: 705, priceHigh: 810 })!;
    expect(quotedPriceText(j)).toBe("$705–$810");
    expect(quotedPriceText({ ...j, sentPrice: 1250 })).toBe("$1,250");
    expect(quotedPriceText({ ...j, priceHigh: 705 })).toBe("$705");
  });

  it("counts days on the calendar, not 24-hour blocks", () => {
    expect(daysBetween("2026-11-26T23:30:00", "2026-11-27T00:15:00")).toBe(1);
    expect(daysBetween("2026-11-26T08:00:00", "2026-11-26T22:00:00")).toBe(0);
    expect(daysBetween("2026-11-26T08:00:00", "2026-11-29T12:00:00")).toBe(3);
    // Across the clock change in early November.
    expect(daysBetween("2026-10-30T12:00:00", "2026-11-03T12:00:00")).toBe(4);
  });
});
