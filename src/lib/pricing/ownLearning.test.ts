import { describe, expect, it } from "vitest";
import { photoAnalysisInstructions } from "@/lib/ai/prompts";
import { AnalyzeRequestSchema } from "@/lib/ai/schemas";
import { withDefaults } from "@/lib/client/settingsStore";
import { normalizeJob, type SavedJob } from "@/lib/jobs/jobs";
import { DEFAULT_DETAILS, DEFAULT_SETTINGS } from "./defaults";
import { computeQuote } from "./engine";
import { setLoadSize } from "./estimate";
import { learnFromOwnQuotes, lessonsFrom, NOTHING_LEARNED, ownerNotes, pricingFor, type OwnLearning } from "./ownLearning";
import type { JobEstimate, Settings } from "./types";

// "HaulCalc said $2,000, I'd charge $2,500, here's why": what one quote
// teaches, how a few of them change the next quote, and what the AI is told.

const s: Settings = structuredClone(DEFAULT_SETTINGS);

/** A half-trailer pile plus a fridge at its flat rate. */
const ai: JobEstimate = {
  summary: "",
  lines: [
    { id: "a", description: "Mixed junk", quantity: 1, cubicYards: 7.25, weightLbs: 1400, material: "household", category: "mixed_pile", itemId: null },
    { id: "b", description: "Fridge", quantity: 1, cubicYards: 1.5, weightLbs: 250, material: "household", category: "refrigerator", itemId: "fridge" },
  ],
  scope: "single_area",
  prohibitedItems: [],
  stairsFlights: 0,
  accessNotes: "",
  confidence: "medium",
  questionsForCustomer: [],
  networkCalibrationPct: 0,
};

/** Price a job the way the quote screen does, and read the lessons off it the way sending does. */
function send(learned: OwnLearning, o: { estimate?: JobEstimate; ownPrice?: number; settings?: Settings; ai?: JobEstimate } = {}) {
  const settings = o.settings ?? s;
  const aiEstimate = o.ai ?? ai;
  const estimate = o.estimate ?? aiEstimate;
  const p = pricingFor(settings, estimate, learned);
  const quote = computeQuote(p.settings, estimate, DEFAULT_DETAILS, { pricePct: p.pricePct });
  const lessons = lessonsFrom({ settings, aiEstimate, estimate, details: DEFAULT_DETAILS, quote, quoteSettings: p.settings, ownPrice: o.ownPrice ?? null });
  return { quote, ...lessons };
}

describe("what one quote teaches", () => {
  it("is nothing new when the owner sends HaulCalc's price", () => {
    expect(send(NOTHING_LEARNED)).toMatchObject({ sizePct: 0, pricePct: 0 });
  });

  it("is the owner's price against the calculator's when they type one", () => {
    const base = send(NOTHING_LEARNED).quote.suggested;
    expect(send(NOTHING_LEARNED, { ownPrice: Math.round(base * 1.25) })).toMatchObject({ sizePct: 0, pricePct: 25 });
    expect(send(NOTHING_LEARNED, { ownPrice: Math.round(base * 0.8) })).toMatchObject({ sizePct: 0, pricePct: -20 });
    // However far off, it stays within sane limits.
    expect(send(NOTHING_LEARNED, { ownPrice: 90_000 }).pricePct).toBe(200);
    expect(send(NOTHING_LEARNED, { ownPrice: 1 }).pricePct).toBe(-50);
  });

  it("is a size lesson when they say the load is bigger, with no opinion on price", () => {
    const threeQuarters = setLoadSize(ai, s, 0.75);
    const lesson = send(NOTHING_LEARNED, { estimate: threeQuarters });
    // The AI's 7.25 yd³ would have been quoted around 7.6; they said 10.9.
    expect(lesson.sizePct).toBeGreaterThan(35);
    expect(lesson.sizePct).toBeLessThan(50);
    expect(lesson.pricePct).toBeNull();
  });

  it("is both when they set the size and then type a price", () => {
    const half = setLoadSize(ai, s, 0.5);
    const card = computeQuote(s, half, DEFAULT_DETAILS).suggested;
    expect(send(NOTHING_LEARNED, { estimate: half, ownPrice: Math.round(card * 1.1) }).pricePct).toBe(10);
  });

  it("has no size lesson when nothing is priced by the load", () => {
    const flatOnly = { ...ai, lines: [ai.lines[1]] };
    expect(send(NOTHING_LEARNED, { ai: flatOnly })).toMatchObject({ sizePct: null, pricePct: 0 });
  });
});

const sent = (o: Partial<SavedJob> = {}): SavedJob => ({
  ...normalizeJob({ id: Math.random().toString(36).slice(2), createdAt: "2026-11-20T10:00:00", priceLow: 400, priceHigh: 500 })!,
  ownSizePct: 0,
  ownPricePct: 0,
  ...o,
});
const times = (n: number, o: Partial<SavedJob>) => Array.from({ length: n }, () => sent(o));

describe("what a few quotes add up to", () => {
  it("waits for three photo quotes", () => {
    expect(learnFromOwnQuotes([])).toEqual(NOTHING_LEARNED);
    expect(learnFromOwnQuotes(times(2, { ownPricePct: 25 }))).toEqual({ quotes: 2, sizePct: null, pricePct: null });
    expect(learnFromOwnQuotes(times(3, { ownPricePct: 25 }))).toEqual({ quotes: 3, sizePct: 0, pricePct: 25 });
  });

  it("takes the middle, so one odd job doesn't swing it", () => {
    const prices = [10, 150, 12, 8].map((ownPricePct) => sent({ ownPricePct }));
    expect(learnFromOwnQuotes(prices).pricePct).toBe(11);
  });

  it("keeps size and price apart", () => {
    const jobs = [...times(3, { ownSizePct: 40, ownPricePct: null }), ...times(3, { ownSizePct: 40, ownPricePct: 10 })];
    expect(learnFromOwnQuotes(jobs)).toEqual({ quotes: 6, sizePct: 40, pricePct: 10 });
    // Two price lessons aren't enough yet, even with plenty of size lessons.
    expect(learnFromOwnQuotes(jobs.slice(0, 5))).toEqual({ quotes: 5, sizePct: 40, pricePct: null });
  });

  it("only counts photo quotes with a lesson, and only the latest ten", () => {
    const ignored = [sent({ source: "quick", ownPricePct: 80 }), sent({ ownSizePct: null, ownPricePct: null })];
    expect(learnFromOwnQuotes([...ignored, ...times(3, {})])).toEqual({ quotes: 3, sizePct: 0, pricePct: 0 });
    expect(learnFromOwnQuotes([...times(10, { ownPricePct: 20 }), ...times(30, { ownPricePct: -40 })])).toMatchObject({
      quotes: 10,
      pricePct: 20,
    });
  });

  it("moves a size lesson by how the finished job turned out", () => {
    const bigger = { won: true, rating: "bigger" as const, actualCubicYards: null, finalPrice: null, dumpWeightLbs: null };
    // Sized 20% up, then the job ran 15% bigger again: 1.20 × 1.15 = 1.38.
    expect(learnFromOwnQuotes(times(3, { ownSizePct: 20, outcome: bigger })).sizePct).toBe(38);
    // A quote that didn't book still shows how the owner prices.
    const lost = { ...bigger, won: false, rating: null };
    expect(learnFromOwnQuotes(times(3, { ownSizePct: 20, outcome: lost })).sizePct).toBe(20);
  });
});

describe("the next quote", () => {
  const usual = (pricePct: number | null, sizePct: number | null = 0): OwnLearning => ({ quotes: 5, sizePct, pricePct });

  it("starts at what the owner has been charging, as its own line", () => {
    const base = send(NOTHING_LEARNED).quote;
    const next = send(usual(25)).quote;
    expect(next.adjustmentPct).toBe(25);
    expect(Math.abs(next.suggested - base.suggested * 1.25)).toBeLessThanOrEqual(5);
    expect(next.lines.at(-1)).toMatchObject({ label: "Your usual adjustment", detail: "+25%, learned from your own quotes" });
    // The load is still the size the AI saw: charging more doesn't invent a bigger pile.
    expect(next.volume).toEqual(base.volume);
    expect(next.costs).toEqual(base.costs);
  });

  it("confirms the adjustment when it's sent as is, and moves it when it's changed again", () => {
    expect(send(usual(25))).toMatchObject({ sizePct: 0, pricePct: 25 });
    const base = send(NOTHING_LEARNED).quote.suggested;
    expect(send(usual(25), { ownPrice: Math.round(base * 1.4) }).pricePct).toBe(40);
  });

  it("sizes loads the way the owner does, on top of what all owners have taught it", () => {
    const base = send(NOTHING_LEARNED).quote;
    const next = send(usual(0, 40));
    expect(next.quote.volume.calibrationPct).toBe(40);
    expect(next.quote.volume.cubicYards.high).toBeCloseTo(base.volume.cubicYards.high * 1.4, 1);
    expect(next).toMatchObject({ sizePct: 40, pricePct: 0 });

    const networked = { ...ai, networkCalibrationPct: 10 };
    const both = send(usual(0, 40), { ai: networked });
    expect(both.quote.volume.calibrationPct).toBe(54); // 1.10 × 1.40
    expect(both.sizePct).toBe(40);
    // With nothing learned yet, the shared correction alone is no lesson about this owner.
    expect(send(NOTHING_LEARNED, { ai: networked }).sizePct).toBe(0);
  });

  it("leaves a size the owner picked at exactly their rate card", () => {
    const half = setLoadSize(ai, s, 0.5);
    const q = send(usual(25, 40), { estimate: half }).quote;
    expect(q.adjustmentPct).toBe(0);
    expect(q.suggested).toBe(computeQuote(s, half, DEFAULT_DETAILS).suggested);
  });

  it("lets a correction typed in My rates set the size, and the switch turn it all off", () => {
    const typed = { ...s, calibrationPct: 5 };
    const q = send(usual(25, 40), { settings: typed }).quote;
    expect(q.volume.calibrationPct).toBe(5);
    expect(q.adjustmentPct).toBe(25);

    const off = { ...s, learning: { ...s.learning, fromMyQuotes: false } };
    expect(pricingFor(off, ai, usual(25, 40))).toEqual({ settings: off, pricePct: 0 });
    expect(withDefaults({ learning: { shareData: false, useNetwork: true } }).learning.fromMyQuotes).toBe(true);
  });
});

describe("the owner's reasons", () => {
  const noted = (o: Partial<SavedJob>) => sent({ aiPrice: 2000, ownerPrice: 2500, priceReason: "Heavier than it looks", ...o });

  it("become notes the AI reads with the next photos", () => {
    expect(ownerNotes([noted({}), noted({ ownerPrice: 1500, priceReason: " mostly  empty boxes " })])).toEqual([
      "Charged 25% more than the app's estimate ($2,500 vs $2,000): Heavier than it looks",
      "Charged 25% less than the app's estimate ($1,500 vs $2,000): mostly empty boxes",
    ]);
  });

  it("skip quotes with no reason, no change, or no AI price", () => {
    expect(ownerNotes([noted({ priceReason: " " }), noted({ ownerPrice: 2000 }), noted({ aiPrice: null }), noted({ source: "quick" })])).toEqual([]);
  });

  it("are capped in number and length", () => {
    const notes = ownerNotes(Array.from({ length: 20 }, () => noted({ priceReason: "x".repeat(900) })));
    expect(notes).toHaveLength(8);
    expect(notes[0].length).toBeLessThan(300);
  });

  it("go into the AI's instructions only when there are some", () => {
    const req = AnalyzeRequestSchema.parse({
      photos: [{ mediaType: "image/png", data: "abc" }],
      trailer: { name: "trailer", cubicYards: 14.5 },
      flatItems: [],
      prohibitedItems: [],
    });
    expect(req.ownerNotes).toEqual([]);
    expect(photoAnalysisInstructions(req)).not.toContain("owner_notes");
    const withNotes = photoAnalysisInstructions({ ...req, ownerNotes: ownerNotes([noted({})]) });
    expect(withNotes).toContain("<owner_notes>");
    expect(withNotes).toContain("- Charged 25% more than the app's estimate ($2,500 vs $2,000): Heavier than it looks");
    expect(withNotes.indexOf("</owner_notes>")).toBeLessThan(withNotes.indexOf("Estimate the job"));
  });
});
