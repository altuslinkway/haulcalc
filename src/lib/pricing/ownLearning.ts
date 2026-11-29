import type { SavedJob } from "@/lib/jobs/jobs";
import { RATING_RATIO } from "@/lib/learning/learn";
import { CALIBRATION_LIMITS, computeQuote, flatItemFor, rangeFactors } from "./engine";
import type { JobDetails, JobEstimate, Quote, Settings } from "./types";

// Learning how one owner prices. Every photo quote they send is a lesson:
// HaulCalc would have said $2,000, they said $2,500. Two things can differ,
// and each is learned on its own so neither distorts the other:
//
// - Size: the owner says the load is bigger or smaller than the AI did (they
//   tapped a size or edited the items). Later loads are sized that way.
// - Price: the owner types a different price for the job as sized. Later
//   quotes carry that as "your usual adjustment".
//
// Their reasons go to the AI with the next photos. (Pooling across all
// owners happens in learning/.)

/** A lesson needs a few quotes behind it before it's applied. */
export const MIN_QUOTES_TO_LEARN = 3;
/** Only the latest quotes count, so it keeps up as the owner and the AI change. */
export const RECENT_QUOTES = 10;
const MAX_NOTES = 8;
const MAX_NOTE_LENGTH = 200;

const clamp = (n: number) => Math.min(CALIBRATION_LIMITS.max, Math.max(CALIBRATION_LIMITS.min, n));
// `|| 0` turns the -0 that rounding a hair under zero gives into plain 0.
const pctOf = (ratio: number) => clamp(Math.round((ratio - 1) * 100)) || 0;
const mid = (r: { low: number; high: number }) => (r.low + r.high) / 2;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface OwnLearning {
  /** Photo quotes that carry a lesson, of the latest few. */
  quotes: number;
  /** How much bigger the owner sizes loads than the AI. Null until there are enough quotes. */
  sizePct: number | null;
  /** How much more the owner charges than the calculator. Null until there are enough quotes. */
  pricePct: number | null;
}

export const NOTHING_LEARNED: OwnLearning = { quotes: 0, sizePct: null, pricePct: null };

/**
 * The settings and price adjustment a photo quote should start from for this
 * owner. The size lesson sits on top of what all owners have taught the app,
 * so that keeps improving underneath; a correction typed in My rates wins.
 */
export function pricingFor(
  settings: Settings,
  estimate: JobEstimate,
  learned: OwnLearning,
): { settings: Settings; pricePct: number } {
  if (!settings.learning.fromMyQuotes) return { settings, pricePct: 0 };
  const pricePct = learned.pricePct ?? 0;
  if (settings.calibrationPct !== null || !learned.sizePct) return { settings, pricePct };
  const network = settings.learning.useNetwork ? estimate.networkCalibrationPct || 0 : 0;
  const combined = pctOf((1 + network / 100) * (1 + learned.sizePct / 100));
  return { settings: { ...settings, calibrationPct: combined }, pricePct };
}

/**
 * How much bigger the owner sized the load than HaulCalc would have without
 * knowing them: +50 when the AI saw a half load and they said three quarters.
 * Leaving the size alone gives back the correction already applied, so
 * accepted quotes confirm it instead of drifting. Null when nothing in the
 * AI's estimate is priced by the load.
 */
export function sizeLessonPct(settings: Settings, aiEstimate: JobEstimate, ownerQuote: Quote): number | null {
  const aiLoad = aiEstimate.lines.filter((l) => !flatItemFor(l, settings)).reduce((s, l) => s + l.cubicYards, 0);
  if (!(aiLoad > 0)) return null;
  // The middle of the range HaulCalc would quote with no correction of the owner's own.
  const baseline = mid(rangeFactors({ ...settings, calibrationPct: null }, { ...aiEstimate, sizedByOwner: false }));
  return pctOf(mid(ownerQuote.volume.cubicYards) / (aiLoad * baseline));
}

/**
 * How far the owner's typed price is from the calculator's price for the job
 * as they sized it: +25 for $2,500 against $2,000. `unadjusted` is that
 * price before any learned adjustment.
 */
export function priceLessonPct(ownerPrice: number, unadjusted: number): number | null {
  return ownerPrice > 0 && unadjusted > 0 ? pctOf(ownerPrice / unadjusted) : null;
}

/** Both lessons from one photo quote as it's sent. */
export function lessonsFrom(args: {
  settings: Settings;
  aiEstimate: JobEstimate;
  /** The estimate as the owner left it. */
  estimate: JobEstimate;
  details: JobDetails;
  /** The quote the owner saw, sized and adjusted for them. */
  quote: Quote;
  /** The settings that quote was priced with (see `pricingFor`). */
  quoteSettings: Settings;
  /** The price the owner typed over it, if they did. */
  ownPrice: number | null;
}): { sizePct: number | null; pricePct: number | null } {
  const { settings, aiEstimate, estimate, details, quote, quoteSettings, ownPrice } = args;
  const sizePct = sizeLessonPct(settings, aiEstimate, quote);
  let pricePct: number | null;
  if (ownPrice !== null) {
    pricePct = priceLessonPct(ownPrice, computeQuote(quoteSettings, estimate, details).suggested);
  } else {
    // Sent as it stood: confirms the adjustment in it. A size the owner set is priced
    // straight off their rate card with no adjustment, so it says nothing either way.
    pricePct = estimate.sizedByOwner ? null : quote.adjustmentPct;
  }
  return { sizePct, pricePct };
}

type Lesson = Pick<SavedJob, "source" | "ownSizePct" | "ownPricePct" | "outcome">;

/**
 * What the owner's latest photo quotes (newest first) add up to. Medians, so
 * one odd job doesn't swing it. A finished job's "bigger" or "smaller" rating
 * moves that job's size lesson the same way.
 */
export function learnFromOwnQuotes(jobs: Lesson[]): OwnLearning {
  const recent = jobs
    .filter((j) => j.source === "photos" && (j.ownSizePct !== null || j.ownPricePct !== null))
    .slice(0, RECENT_QUOTES);
  const sizes = recent
    .filter((j) => j.ownSizePct !== null)
    .map((j) => {
      const turnedOut = j.outcome?.won && j.outcome.rating ? RATING_RATIO[j.outcome.rating] : 1;
      return ((1 + j.ownSizePct! / 100) * turnedOut - 1) * 100;
    });
  const prices = recent.filter((j) => j.ownPricePct !== null).map((j) => j.ownPricePct!);
  const settle = (xs: number[]) => (xs.length >= MIN_QUOTES_TO_LEARN ? clamp(Math.round(median(xs))) : null);
  return { quotes: recent.length, sizePct: settle(sizes), pricePct: settle(prices) };
}

type Noted = Pick<SavedJob, "source" | "aiPrice" | "ownerPrice" | "priceReason">;

/**
 * The owner's own words on recent jobs they priced differently, for the AI to
 * read with the next photos: "Charged 25% more than the app's estimate
 * ($2,500 vs $2,000): heavier than it looks".
 */
export function ownerNotes(jobs: Noted[]): string[] {
  const notes: string[] = [];
  for (const j of jobs) {
    const reason = j.priceReason.trim().replace(/\s+/g, " ").slice(0, MAX_NOTE_LENGTH);
    if (j.source !== "photos" || !reason || !j.aiPrice || !j.ownerPrice || j.aiPrice === j.ownerPrice) continue;
    const pct = Math.round((Math.abs(j.ownerPrice - j.aiPrice) / j.aiPrice) * 100);
    notes.push(
      `Charged ${pct}% ${j.ownerPrice > j.aiPrice ? "more" : "less"} than the app's estimate (${money(j.ownerPrice)} vs ${money(j.aiPrice)}): ${reason}`,
    );
    if (notes.length === MAX_NOTES) break;
  }
  return notes;
}
