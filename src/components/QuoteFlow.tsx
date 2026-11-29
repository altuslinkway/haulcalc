"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { MAX_PHOTOS } from "@/lib/ai/limits";
import { postJson } from "@/lib/client/api";
import { sendFeedback, toFeedbackLines } from "@/lib/client/feedback";
import { saveJob, useJobs, type SavedJob } from "@/lib/client/jobsStore";
import { confirmPrices, usePricesConfirmed } from "@/lib/client/onboarding";
import { preparePhoto, type Photo } from "@/lib/client/photos";
import { saveSettings, useSettings } from "@/lib/client/settingsStore";
import { DEFAULT_DETAILS, TRAILERS } from "@/lib/pricing/defaults";
import { capacityOf, computeQuote, EIGHTH, LOAD_SIZES, loadPrice, taxOn } from "@/lib/pricing/engine";
import { setLoadSize } from "@/lib/pricing/estimate";
import {
  buildPhotoRequestMessage,
  buildQuickQuoteMessage,
  buildQuoteMessage,
  smsHref,
  type QuoteStyle,
} from "@/lib/pricing/message";
import {
  learnFromOwnQuotes,
  lessonsFrom,
  MIN_QUOTES_TO_LEARN,
  NOTHING_LEARNED,
  ownerNotes,
  pricingFor,
  type OwnLearning,
} from "@/lib/pricing/ownLearning";
import { EMPTY_PICK, quickEstimate, quickSummary, type QuickPick } from "@/lib/pricing/quick";
import type { JobDetails, JobEstimate, Quote, Range, Settings } from "@/lib/pricing/types";
import { ItemsEditor } from "./ItemsEditor";
import {
  blankWhenZero,
  buttonClass,
  inputClass,
  linkClass,
  money,
  moneyRange,
  NumberField,
  PageTitle,
  parseOptionalNumber,
  Section,
  Segmented,
  Stepper,
  Tag,
  TextArea,
  TextField,
  Toggle,
} from "./ui";

type Mode = "photos" | "quick";
const MODES = [
  { value: "photos", label: "From photos" },
  { value: "quick", label: "Quick quote" },
] as const;

const newId = () => crypto.randomUUID();
const mid = (r: { low: number; high: number }) => Math.round((r.low + r.high) / 2);

/** The parts of a saved job that are the same however it was priced. */
function jobBase(
  details: JobDetails,
  quote: Quote,
  total: Range,
  message: string,
): Omit<SavedJob, "id" | "summary" | "source" | "sentPrice" | "aiCubicYards" | "quotedCubicYards" | "calibrationPct" | "shared" | "trailerCubicYards"> {
  return {
    createdAt: new Date().toISOString(),
    customerName: details.customerName.trim(),
    customerPhone: details.customerPhone.trim(),
    priceLow: total.low,
    priceHigh: total.high,
    estCosts: { dump: mid(quote.costs.dump), gas: mid(quote.costs.gas), helpers: mid(quote.costs.helpers) },
    status: "quoted",
    jobDate: null,
    arrival: "",
    message,
    followedUpAt: null,
    addedOnSite: "",
    aiPrice: null,
    ownerPrice: null,
    priceReason: "",
    ownSizePct: null,
    ownPricePct: null,
    doneAt: null,
    finalPrice: null,
    paidWith: null,
    dumpFeePaid: null,
    outcome: null,
  };
}

export function QuoteFlow() {
  const settings = useSettings();
  const [mode, setMode] = useState<Mode>("photos");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [notes, setNotes] = useState("");
  const [details, setDetails] = useState<JobDetails>(DEFAULT_DETAILS);
  const [estimate, setEstimate] = useState<JobEstimate | null>(null);
  const [aiEstimate, setAiEstimate] = useState<JobEstimate | null>(null);
  const [quoteId, setQuoteId] = useState("");
  const [demo, setDemo] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [busy, setBusy] = useState<"photos" | "analyzing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<QuickPick>(EMPTY_PICK);
  // Made when the quick quote is first sent: random ids can't be made while the page is prerendered.
  const quickId = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // What HaulCalc has learned from this owner's own quotes: how they size loads and what they charge.
  const jobs = useJobs();
  const learned = useMemo(() => (settings.learning.fromMyQuotes ? learnFromOwnQuotes(jobs) : NOTHING_LEARNED), [settings, jobs]);
  // The owner's own price, typed over HaulCalc's. It lasts until the quote under it changes.
  const [own, setOwn] = useState<{ base: number; value: number } | null>(null);
  const [priceReason, setPriceReason] = useState("");

  const quotePricing = useMemo(() => (estimate ? pricingFor(settings, estimate, learned) : null), [settings, estimate, learned]);
  const quote = useMemo(
    () => (estimate && quotePricing ? computeQuote(quotePricing.settings, estimate, details, { pricePct: quotePricing.pricePct }) : null),
    [quotePricing, estimate, details],
  );
  /** What HaulCalc quotes from the AI's untouched estimate: the number the owner's price is shown against. */
  const aiQuote = useMemo(() => {
    if (!aiEstimate) return null;
    const p = pricingFor(settings, aiEstimate, learned);
    return computeQuote(p.settings, aiEstimate, details, { pricePct: p.pricePct });
  }, [settings, learned, aiEstimate, details]);
  const ownPrice = quote && own && own.base === quote.suggested && own.value !== quote.suggested ? own.value : null;
  const quick = useMemo(() => {
    const e = quickEstimate(settings, pick);
    return { estimate: e, quote: computeQuote(settings, e, details), what: quickSummary(settings, pick, details.extraCharges) };
  }, [settings, pick, details]);
  const setDetail = <K extends keyof JobDetails>(key: K, value: JobDetails[K]) =>
    setDetails((d) => ({ ...d, [key]: value }));

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy("photos");
    try {
      const room = MAX_PHOTOS - photos.length;
      const prepared = await Promise.all(Array.from(files).slice(0, room).map(preparePhoto));
      setPhotos((p) => [...p, ...prepared]);
      if (files.length > room) setError(`Only ${MAX_PHOTOS} photos per quote, so the first ${room} were kept.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that photo.");
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function analyze() {
    setError(null);
    setBusy("analyzing");
    try {
      const res = await postJson<{ estimate: JobEstimate; demo?: boolean }>("/api/analyze", {
        photos: photos.map(({ mediaType, data }) => ({ mediaType, data })),
        customerNotes: notes,
        trailer: {
          name: TRAILERS.find((t) => t.id === settings.trailer.preset)?.label.toLowerCase() ?? "trailer",
          cubicYards: capacityOf(settings),
        },
        flatItems: settings.flatItems.map(({ id, name }) => ({ id, name })),
        prohibitedItems: settings.prohibitedItems,
        ownerNotes: ownerNotes(jobs),
      });
      setOwn(null);
      setPriceReason("");
      setEstimate(res.estimate);
      setAiEstimate(res.estimate);
      setQuoteId(newId());
      setDemo(Boolean(res.demo));
      setDetails((d) => ({ ...d, stairsFlights: null }));
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setPhotos([]);
    setNotes("");
    setDetails(DEFAULT_DETAILS);
    setEstimate(null);
    setAiEstimate(null);
    setPick(EMPTY_PICK);
    setOwn(null);
    setPriceReason("");
    quickId.current = null;
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Save the sent quote to Jobs and, if the owner shares data, send the AI's guess next to their corrections. */
  function recordSent(sentPrice: number | null, total: Range, message: string) {
    if (!estimate || !quote || !quotePricing || !aiEstimate || !aiQuote) return;
    const totalCy = (e: JobEstimate) => e.lines.reduce((s, l) => s + l.cubicYards, 0);
    const shared = settings.learning.shareData;
    // The lesson in this quote: what the owner charged against what HaulCalc would have.
    const ownerPrice = ownPrice ?? quote.suggested;
    const lessons = lessonsFrom({ settings, aiEstimate, estimate, details, quote, quoteSettings: quotePricing.settings, ownPrice });
    saveJob({
      ...jobBase(details, quote, total, message),
      id: quoteId,
      summary: estimate.summary,
      source: "photos",
      sentPrice,
      aiCubicYards: totalCy(aiEstimate),
      quotedCubicYards: totalCy(estimate),
      trailerCubicYards: capacityOf(settings),
      calibrationPct: quote.volume.calibrationPct,
      shared,
      aiPrice: aiQuote.suggested,
      ownerPrice,
      priceReason: ownerPrice !== aiQuote.suggested ? priceReason.trim() : "",
      ownSizePct: lessons.sizePct,
      ownPricePct: lessons.pricePct,
    });
    if (shared) {
      sendFeedback({
        id: quoteId,
        quote: {
          scope: aiEstimate.scope,
          confidence: aiEstimate.confidence,
          trailerCubicYards: capacityOf(settings),
          aiLines: toFeedbackLines(aiEstimate.lines),
          sentLines: toFeedbackLines(estimate.lines),
          calibrationPct: quote.volume.calibrationPct,
        },
      });
    }
  }

  /** Quick quotes go to Jobs too. There's no AI guess in them, so nothing goes to shared learning. */
  function recordQuickSent(sentPrice: number | null, total: Range, message: string) {
    const cy = quick.estimate.lines.reduce((s, l) => s + l.cubicYards, 0);
    saveJob({
      ...jobBase(details, quick.quote, total, message),
      id: (quickId.current ??= newId()),
      summary: `Quick quote: ${quick.what}`,
      source: "quick",
      sentPrice,
      aiCubicYards: 0,
      quotedCubicYards: cy,
      trailerCubicYards: capacityOf(settings),
      calibrationPct: 0,
      shared: false,
    });
  }

  const photoCard = (
    <Section
      title="Customer photos"
      subtitle="More angles, better price."
      action={photos.length > 0 && <span className="pt-1 text-sm whitespace-nowrap text-stone-500 tabular-nums">{photos.length} of {MAX_PHOTOS}</span>}
    >
      <div className="grid grid-cols-4 gap-2">
        {photos.map((p, i) => (
          <div key={p.id} className="relative aspect-square overflow-hidden rounded-md bg-stone-200">
            {/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
            <img src={p.previewUrl} alt={`Customer photo ${i + 1}`} className="h-full w-full object-cover" />
            <button
              type="button"
              aria-label={`Remove photo ${i + 1}`}
              onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))}
              className="absolute top-1 right-1 flex h-8 w-8 items-center justify-center rounded-full bg-stone-900/75 text-stone-100"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={busy !== null}
            className={`flex flex-col items-center justify-center gap-1 rounded-md border-[1.5px] border-dashed border-stone-500 text-stone-700 active:bg-stone-100 ${
              photos.length === 0 ? "col-span-4 min-h-28" : "aspect-square"
            }`}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <path d="M12 10v6M9 13h6" />
            </svg>
            <span className="text-[13px] font-bold">{busy === "photos" ? "Loading…" : photos.length === 0 ? "Add the customer's photos" : "Add"}</span>
          </button>
        )}
      </div>
      <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />
      <p className="mt-2 text-xs text-stone-500">
        Photos go to our AI to size up the job. We don&apos;t keep them.{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          Privacy
        </Link>
      </p>
    </Section>
  );

  return (
    <div className="space-y-6">
      <PageTitle
        title="New quote"
        action={
          <button
            type="button"
            aria-expanded={askOpen}
            onClick={() => setAskOpen((o) => !o)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border-[1.5px] border-stone-900 px-3 font-display text-[15px] font-bold active:bg-stone-100"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5h16v11H8l-4 4z" />
            </svg>
            Ask for photos
          </button>
        }
      />
      <StarterPrices settings={settings} />
      {askOpen && <PhotoRequest settings={settings} phone={details.customerPhone} onClose={() => setAskOpen(false)} />}

      <Segmented label="How to price it" value={mode} onChange={setMode} options={MODES} />

      {mode === "photos" && photoCard}

      <Section title="Customer">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Name" value={details.customerName} onChange={(v) => setDetail("customerName", v)} />
            <TextField
              label="Phone"
              placeholder="To text the quote"
              inputMode="tel"
              value={details.customerPhone}
              onChange={(v) => setDetail("customerPhone", v)}
            />
          </div>
          <NumberField
            label="Miles away"
            suffix="mi"
            value={details.distanceMiles}
            onChange={(v) => setDetail("distanceMiles", v)}
            hint={settings.extras.perMile > 0 ? `First ${settings.extras.freeMiles} mi free, then ${money(settings.extras.perMile)} a mile` : undefined}
          />
          {settings.extras.curbsidePct > 0 && (
            <Toggle
              label="Curbside pickup"
              hint={`They bring it all to the curb or driveway: ${settings.extras.curbsidePct}% off, no stairs`}
              checked={details.curbside}
              onChange={(v) => setDetail("curbside", v)}
            />
          )}
          {mode === "photos" && (
            <TextArea
              label="What they said"
              placeholder="e.g. Everything in the garage plus a mattress upstairs."
              value={notes}
              onChange={setNotes}
              rows={2}
            />
          )}
        </div>
      </Section>

      {mode === "quick" ? (
        <QuickQuote
          settings={settings}
          pick={pick}
          onPick={setPick}
          details={details}
          onDetails={setDetails}
          estimate={quick.estimate}
          quote={quick.quote}
          what={quick.what}
          onSent={recordQuickSent}
          onReset={reset}
        />
      ) : (
        <>
          {!askOpen && (
            <button
              type="button"
              onClick={() => {
                setAskOpen(true);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="flex min-h-12 w-full items-center justify-between gap-3 border-y border-stone-200 py-2 text-left"
            >
              <span className="text-[15px]">
                <span className="font-semibold">Need photos first?</span>{" "}
                <span className="text-stone-600">
                  {settings.standardQuestions.length > 0
                    ? `Send the request with your ${settings.standardQuestions.length} customer question${settings.standardQuestions.length === 1 ? "" : "s"}`
                    : "Send the photo request"}
                </span>
              </span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent" aria-hidden="true">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          )}

          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-[15px] text-red-800">
              {error}
            </p>
          )}

          <button
            type="button"
            className={`${buttonClass.primary} min-h-14 w-full text-xl`}
            disabled={photos.length === 0 || busy !== null}
            onClick={analyze}
          >
            {busy === "analyzing" ? (
              <>
                <Spinner /> Sizing up the job…
              </>
            ) : estimate ? (
              "Re-analyze photos"
            ) : (
              "Price this job"
            )}
          </button>
          {busy === "analyzing" && <p className="text-center text-sm text-stone-500">Usually takes 15–40 seconds.</p>}

          {estimate && quote && (
            <div ref={resultsRef} className="scroll-mt-4 space-y-6 pt-2">
              <PriceHero
                quote={quote}
                estimate={estimate}
                settings={settings}
                customerName={details.customerName}
                demo={demo}
                onChange={setEstimate}
              />
              <YourPrice
                suggested={quote.suggested}
                aiSuggested={aiQuote?.suggested ?? quote.suggested}
                ownPrice={ownPrice}
                onPrice={(value) => setOwn(value === null ? null : { base: quote.suggested, value })}
                reason={priceReason}
                onReason={setPriceReason}
                learned={learned}
                learning={settings.learning.fromMyQuotes}
              />
              {quote.warnings.length > 0 && <Warnings warnings={quote.warnings} />}
              <WhatWeSaw estimate={estimate} />
              <ItemsEditor
                settings={settings}
                estimate={estimate}
                onChange={setEstimate}
                onReset={
                  aiEstimate
                    ? () => {
                        setEstimate(aiEstimate);
                        setDetails((d) => ({ ...d, stairsFlights: null }));
                      }
                    : undefined
                }
              />
              <Adjust estimate={estimate} onChange={setEstimate} details={details} onDetailsChange={setDetails} />
              <Breakdown quote={quote} settings={settings} />
              <SendQuote
                key={quoteId}
                quote={ownPrice !== null ? { ...quote, total: { low: ownPrice, high: ownPrice }, suggested: ownPrice } : quote}
                details={details}
                onDetails={setDetails}
                allowRange
                build={(style, price, offer, pct) => buildQuoteMessage(settings, estimate, details, offer, style, price, pct)}
                onSent={recordSent}
              />
              <button type="button" className={`${buttonClass.secondary} w-full`} onClick={reset}>
                Start a new quote
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Shown until a new owner sets their own rates or accepts the starter ones. */
function StarterPrices({ settings }: { settings: Settings }) {
  const confirmed = usePricesConfirmed();
  if (confirmed) return null;
  return (
    <section className="rounded-md border-[1.5px] border-stone-900 p-4">
      <h2 className="font-display text-xl leading-tight font-bold">First, make the prices yours</h2>
      <p className="mt-1 text-[15px] text-stone-700">
        HaulCalc starts you on typical prices: {money(settings.loadPrices.quarter)} for a 1/4 load up to{" "}
        {money(settings.loadPrices.full)} for a full one. Every quote uses what&apos;s in My rates.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href="/settings" className={buttonClass.primary}>
          Set my prices
        </Link>
        <button type="button" className={buttonClass.secondary} onClick={confirmPrices}>
          These are fine
        </button>
      </div>
    </section>
  );
}

const QUICK_SIZES = [{ key: "none", label: "Items only", fraction: 0 }, EIGHTH, ...LOAD_SIZES] as const;

function QuickQuote({
  settings,
  pick,
  onPick,
  details,
  onDetails,
  estimate,
  quote,
  what,
  onSent,
  onReset,
}: {
  settings: Settings;
  pick: QuickPick;
  onPick: (p: QuickPick) => void;
  details: JobDetails;
  onDetails: (d: JobDetails) => void;
  estimate: JobEstimate;
  quote: Quote;
  what: string;
  onSent: (sentPrice: number | null, total: Range, message: string) => void;
  onReset: () => void;
}) {
  const setCount = (id: string, n: number) => onPick({ ...pick, items: { ...pick.items, [id]: Math.max(0, n) } });
  const empty = estimate.lines.length === 0 && !details.extraCharges.some((c) => c.amount > 0);

  return (
    <>
      <Section title="How much junk?" subtitle="Charged by the load. Add flat-rate items below.">
        <div role="radiogroup" aria-label="Load size" className="grid grid-cols-3 gap-1.5">
          {QUICK_SIZES.map((size) => {
            // "Full" stays picked for 2 or more full loads.
            const on = size.fraction === 1 ? pick.fraction >= 1 : pick.fraction === size.fraction;
            return (
              <button
                key={size.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onPick({ ...pick, fraction: size.fraction === 1 && pick.fraction >= 1 ? pick.fraction : size.fraction })}
                className={`flex min-h-[60px] flex-col items-center justify-center rounded-md px-1 ${
                  on ? "bg-accent text-white" : "border border-stone-400 bg-white text-stone-900 active:bg-stone-100"
                }`}
              >
                <span className="font-display text-lg leading-tight font-bold">{size.label}</span>
                <span className={`text-[13px] tabular-nums ${on ? "text-white/85" : "text-stone-500"}`}>
                  {size.fraction === 0 ? "$0" : money(loadPrice(size.fraction, settings))}
                </span>
              </button>
            );
          })}
        </div>
        {pick.fraction >= 1 && (
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-stone-200 pt-3">
            <span>
              <span className="block text-[15px] font-semibold">How many full loads?</span>
              <span className="block text-[13px] text-stone-500">{money(settings.loadPrices.full)} each</span>
            </span>
            <Stepper label="full loads" min={1} value={Math.round(pick.fraction)} onChange={(n) => onPick({ ...pick, fraction: Math.max(1, n) })} />
          </div>
        )}
      </Section>

      <Section title="Plus items">
        <ul className="divide-y divide-stone-200">
          {settings.flatItems.map((item) => (
            <li key={item.id} className="flex min-h-14 items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{item.name}</span>
                <span className="block text-[13px] text-stone-500">{money(item.price)} each</span>
              </span>
              <Stepper label={item.name} value={pick.items[item.id] ?? 0} onChange={(n) => setCount(item.id, n)} />
            </li>
          ))}
          <li className="flex min-h-14 items-center justify-between gap-3">
            <span>
              <span className="block text-[15px] font-semibold">Flights of stairs</span>
              <span className="block text-[13px] text-stone-500">{money(settings.extras.stairsPerFlight)} each</span>
            </span>
            <Stepper
              label="flights of stairs"
              value={details.stairsFlights ?? 0}
              onChange={(n) => onDetails({ ...details, stairsFlights: n })}
            />
          </li>
        </ul>
        {settings.flatItems.length === 0 && (
          <p className="text-sm text-stone-500">
            No flat-rate items yet.{" "}
            <Link href="/settings" className={linkClass}>
              Add some in My rates
            </Link>
          </p>
        )}
        <div className="border-t border-stone-200 pt-3">
          <ExtraCharges details={details} onChange={onDetails} />
        </div>
      </Section>

      {empty && (
        <p className="rounded-md border-[1.5px] border-dashed border-stone-400 px-4 py-5 text-center text-[15px] text-stone-600">
          Pick a load size or some items to see the price.
        </p>
      )}

      {!empty && (
        <>
          {quote.warnings.length > 0 && <Warnings warnings={quote.warnings} />}
          <Breakdown quote={quote} settings={settings} />
          <SendQuote
            quote={quote}
            details={details}
            onDetails={onDetails}
            allowRange={false}
            build={(_, price, __, pct) => buildQuickQuoteMessage(settings, details, what || "the job", price, pct)}
            caption={`${what ? what[0].toUpperCase() + what.slice(1) : "Charges only"}${quote.minimumApplied ? ", your minimum" : ""}`}
            onSent={onSent}
          />
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={onReset}>
            Start a new quote
          </button>
        </>
      )}
    </>
  );
}

function Spinner() {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />;
}

function CopyButton({
  text,
  label = "Copy",
  onCopied,
  variant = "primary",
  icon = false,
  className,
}: {
  text: string;
  label?: string;
  onCopied?: () => void;
  variant?: "primary" | "secondary";
  /** Just a copy icon, for the send bar. */
  icon?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={icon ? (copied ? "Copied" : "Copy the message") : undefined}
      className={className ?? buttonClass[variant]}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          onCopied?.();
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked: the text is still selectable in the box.
        }
      }}
    >
      {icon ? (
        copied ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12l5 5 9-10" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
          </svg>
        )
      ) : copied ? (
        "Copied ✓"
      ) : (
        label
      )}
    </button>
  );
}

function PhotoRequest({ settings, phone, onClose }: { settings: Settings; phone: string; onClose: () => void }) {
  const message = buildPhotoRequestMessage(settings);
  return (
    <section className="rounded-md border-[1.5px] border-stone-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl leading-tight font-bold">Ask for photos</h2>
          <p className="mt-0.5 text-sm text-stone-500">Good photos and answers up front mean the price holds on site.</p>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="-mt-1.5 -mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-stone-700 active:bg-stone-100"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <p className="mt-3 ml-auto max-w-[94%] rounded-[18px_18px_4px_18px] bg-accent px-4 py-3 text-[15px] leading-snug whitespace-pre-wrap text-white">
        {message}
      </p>
      <QuestionsEditor settings={settings} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <CopyButton text={message} />
        <a className={buttonClass.secondary} href={smsHref(phone, message)}>
          Text it
        </a>
      </div>
    </section>
  );
}

/** The questions that go out with every photo request, editable where they're used. Saved to My rates. */
function QuestionsEditor({ settings }: { settings: Settings }) {
  const [draft, setDraft] = useState("");
  const setQuestions = (standardQuestions: string[]) => saveSettings({ ...settings, standardQuestions });
  const add = () => {
    const q = draft.trim();
    if (!q) return;
    setQuestions([...settings.standardQuestions, q]);
    setDraft("");
  };

  return (
    <div className="mt-5">
      <h3 className="font-display text-lg font-bold">Questions for every customer</h3>
      <ul className="divide-y divide-stone-200">
        {settings.standardQuestions.map((q, i) => (
          <li key={`${q}-${i}`} className="flex min-h-11 items-center justify-between gap-2 text-sm text-stone-800">
            <span className="py-2">{q}</span>
            <button
              type="button"
              aria-label={`Remove question: ${q}`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-stone-500 active:bg-stone-100"
              onClick={() => setQuestions(settings.standardQuestions.filter((_, j) => j !== i))}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className={inputClass}
          placeholder="Add a question"
          aria-label="Add a question"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className={`${buttonClass.secondary} py-2`} disabled={!draft.trim()}>
          Add
        </button>
      </form>
    </div>
  );
}

function PriceHero({
  quote,
  estimate,
  settings,
  customerName,
  demo,
  onChange,
}: {
  quote: Quote;
  estimate: JobEstimate;
  settings: Settings;
  customerName: string;
  demo: boolean;
  onChange: (e: JobEstimate) => void;
}) {
  const capacity = capacityOf(settings);
  const fillLow = Math.min(1, quote.volume.totalCubicYards.low / capacity);
  const fillHigh = Math.min(1, quote.volume.totalCubicYards.high / capacity);
  const range = quote.total.low !== quote.total.high;
  const sizes = [EIGHTH, ...LOAD_SIZES];
  const picked = estimate.sizedByOwner
    ? sizes.find((s) => Math.abs(quote.volume.trailerFraction.high - s.fraction) < 0.005)?.key
    : undefined;
  const notes = [
    quote.volume.loads > 1 ? `About ${quote.volume.loads} trailer loads` : "",
    quote.volume.calibrationPct !== 0
      ? `${quote.volume.calibrationPct > 0 ? "+" : ""}${quote.volume.calibrationPct}% learned from ${
          quote.volume.calibrationSource === "owner" ? "your" : "all owners'"
        } past jobs`
      : "",
    quote.minimumApplied ? "Raised to your minimum charge" : "",
    quote.adjustmentPct !== 0 ? `Includes your usual ${quote.adjustmentPct > 0 ? "+" : ""}${quote.adjustmentPct}%` : "",
    quote.tax ? `Plus ${quote.tax.pct}% sales tax` : "",
  ].filter(Boolean);

  return (
    <section className="rounded-md bg-accent p-5 text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold">{customerName.trim() ? `Quote for ${customerName.trim()}` : "Your price"}</span>
        <div className="flex gap-1.5">
          {demo && <Tag tone="onAccent">Demo data</Tag>}
          <Tag tone="onAccent">{estimate.confidence} confidence</Tag>
        </div>
      </div>
      <p className="mt-3 font-display text-[56px] leading-none font-extrabold tracking-[-0.02em] tabular-nums">
        {moneyRange(quote.total.low, quote.total.high)}
      </p>
      <p className="mt-1.5 text-[15px] text-white/90">
        {quote.volume.sizeLabel || (estimate.lines.length > 0 ? "Flat-rate items only" : "Nothing listed yet")}
        {range && `, or quote one price: ${money(quote.suggested)}`}
      </p>
      <div className="mt-4">
        <div className="relative h-2.5 overflow-hidden rounded-[2px] bg-white/25" aria-hidden>
          <div className="absolute inset-y-0 left-0 bg-white/50" style={{ width: `${fillHigh * 100}%` }} />
          <div className="absolute inset-y-0 left-0 bg-white" style={{ width: `${fillLow * 100}%` }} />
        </div>
        <p className="mt-1.5 flex justify-between gap-2 text-[13px] text-white/85">
          <span>
            {pct(quote.volume.totalCubicYards.low / capacity) === pct(quote.volume.totalCubicYards.high / capacity)
              ? `Trailer ${pct(quote.volume.totalCubicYards.high / capacity)} full`
              : `Trailer ${pct(quote.volume.totalCubicYards.low / capacity)} to ${pct(quote.volume.totalCubicYards.high / capacity)} full`}
          </span>
          {quote.volume.unseenPct > 0 && <span>Leaves room for {quote.volume.unseenPct}% more</span>}
        </p>
        {notes.map((n) => (
          <p key={n} className="text-[13px] text-white/85">
            {n}
          </p>
        ))}
      </div>
      <div className="mt-4 border-t border-white/30 pt-3">
        <p className="mb-2 text-[15px] font-semibold">Wrong size? It&apos;s really about a…</p>
        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Set the load size">
          {sizes.map((size) => (
            <button
              key={size.key}
              type="button"
              aria-pressed={picked === size.key}
              className={`min-h-12 rounded-md font-display text-lg font-bold ${
                picked === size.key ? "bg-white text-accent" : "border border-white/60 text-white active:bg-white/15"
              }`}
              onClick={() => onChange(setLoadSize(estimate, settings, size.fraction))}
            >
              {size.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-white/85">
          {estimate.sizedByOwner
            ? "Priced at exactly the size you picked. Flat-rate items keep their own price."
            : "Flat-rate items keep their own price."}
        </p>
      </div>
    </section>
  );
}

const pct = (f: number) => `${Math.round(f * 100)}%`;

/**
 * The owner's own number, right under HaulCalc's. Typing a different price
 * and a short reason is how HaulCalc learns how this owner prices.
 */
function YourPrice({
  suggested,
  aiSuggested,
  ownPrice,
  onPrice,
  reason,
  onReason,
  learned,
  learning,
}: {
  /** HaulCalc's price for the job as it stands, after any edits to sizes and items. */
  suggested: number;
  /** HaulCalc's price from the AI's untouched estimate. */
  aiSuggested: number;
  ownPrice: number | null;
  onPrice: (price: number | null) => void;
  reason: string;
  onReason: (reason: string) => void;
  learned: OwnLearning;
  /** Off when the owner has switched learning from their own quotes off. */
  learning: boolean;
}) {
  const price = ownPrice ?? suggested;
  const changed = price !== aiSuggested;
  const status = !learning
    ? ""
    : learned.quotes < MIN_QUOTES_TO_LEARN
      ? `HaulCalc starts adjusting to you after ${MIN_QUOTES_TO_LEARN} photo quotes. ${learned.quotes} sent so far.`
      : `This price already allows for how you priced your last ${learned.quotes} photo quotes.`;

  return (
    <Section title="Would you charge something else?" subtitle="Type your price and why. HaulCalc learns how you price and starts closer next time.">
      <div className="space-y-3">
        <NumberField big label="Your price" prefix="$" value={price} onChange={onPrice} inputMode="numeric" />
        {changed && (
          <TextField
            label="Why the change?"
            placeholder="e.g. heavier than it looks, tight stairs"
            hint={`HaulCalc's own estimate was ${money(aiSuggested)}. Your reason is read with your next photos.`}
            value={reason}
            onChange={onReason}
          />
        )}
        {ownPrice !== null && (
          <button type="button" className={`${linkClass} min-h-11 text-[15px]`} onClick={() => onPrice(null)}>
            Go back to {money(suggested)}
          </button>
        )}
        {status && <p className="text-xs text-stone-500">{status}</p>}
      </div>
    </Section>
  );
}

function Warnings({ warnings }: { warnings: string[] }) {
  return (
    <section className="rounded-md border border-warn-line bg-warn-soft p-4 text-warn">
      <h2 className="mb-1.5 font-display text-lg font-bold">Heads up</h2>
      <ul className="space-y-2 text-[15px] leading-snug">
        {warnings.map((w) => (
          <li key={w} className="flex gap-2">
            <svg className="mt-px flex-none" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4l9 16H3z" />
              <path d="M12 10v4M12 17v.5" />
            </svg>
            <span>{w}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WhatWeSaw({ estimate }: { estimate: JobEstimate }) {
  return (
    <Section title="In the photos" subtitle="What the AI could see. Check it against the pictures.">
      <p className="text-[15px] leading-relaxed text-stone-800">{estimate.summary}</p>
      {estimate.accessNotes && <p className="mt-2 text-[15px] text-stone-600">Access: {estimate.accessNotes}</p>}
      {estimate.questionsForCustomer.length > 0 && (
        <div className="mt-3">
          <p className="text-[15px] font-semibold">Worth asking the customer</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px] text-stone-700">
            {estimate.questionsForCustomer.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function Adjust({
  estimate,
  onChange,
  details,
  onDetailsChange,
}: {
  estimate: JobEstimate;
  onChange: (e: JobEstimate) => void;
  details: JobDetails;
  onDetailsChange: (d: JobDetails) => void;
}) {
  return (
    <Section>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold text-stone-900">Flights of stairs</p>
            <p className="text-xs text-stone-500">{details.stairsFlights === null ? "From the photos" : "Set by you"}</p>
          </div>
          <Stepper
            label="flights of stairs"
            value={details.stairsFlights ?? estimate.stairsFlights}
            onChange={(stairsFlights) => onDetailsChange({ ...details, stairsFlights })}
          />
        </div>

        <ExtraCharges details={details} onChange={onDetailsChange} />

        {estimate.prohibitedItems.length > 0 && (
          <div>
            <p className="mb-1.5 text-[15px] font-semibold text-stone-900">Flagged as something you won&apos;t take</p>
            <ul className="space-y-1.5">
              {estimate.prohibitedItems.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center justify-between gap-3 rounded-md bg-red-50 px-3 py-1">
                  <span className="text-[15px] text-red-900">{p.name}</span>
                  <button
                    type="button"
                    className="min-h-11 text-sm font-bold text-red-800 underline underline-offset-2"
                    onClick={() =>
                      onChange({ ...estimate, prohibitedItems: estimate.prohibitedItems.filter((_, j) => j !== i) })
                    }
                  >
                    Not an issue
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}

/** One-off charges for this job that aren't in My rates: same-day, a long carry, taking something apart. */
function ExtraCharges({ details, onChange }: { details: JobDetails; onChange: (d: JobDetails) => void }) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const charges = details.extraCharges;
  const [open, setOpen] = useState(charges.length > 0);
  const dollars = Number(amount.replace(/[$,\s]/g, ""));
  const ready = label.trim() !== "" && amount.trim() !== "" && Number.isFinite(dollars) && dollars > 0;
  const add = () => {
    if (!ready) return;
    onChange({ ...details, extraCharges: [...charges, { label: label.trim(), amount: Math.round(dollars) }] });
    setLabel("");
    setAmount("");
  };

  if (!open && charges.length === 0) {
    return (
      <button type="button" className={`${linkClass} min-h-11 text-left text-[15px]`} onClick={() => setOpen(true)}>
        Add a charge just for this job
      </button>
    );
  }

  return (
    <div>
      <p className="text-[15px] font-semibold text-stone-900">Other charges</p>
      <p className="text-xs text-stone-500">Just for this job, like same-day, a long carry or taking something apart.</p>
      {charges.length > 0 && (
        <ul className="mt-1 divide-y divide-stone-200">
          {charges.map((c, i) => (
            <li key={`${c.label}-${i}`} className="flex min-h-11 items-center justify-between gap-2 text-[15px]">
              <span className="min-w-0 truncate">{c.label}</span>
              <span className="flex shrink-0 items-center gap-1">
                <span className="tabular-nums">{money(c.amount)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${c.label}`}
                  className="flex h-10 w-10 items-center justify-center rounded-md text-stone-500 active:bg-stone-100"
                  onClick={() => onChange({ ...details, extraCharges: charges.filter((_, j) => j !== i) })}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-2 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className={`${inputClass} flex-1`}
          placeholder="What for"
          aria-label="Other charge, what for"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <input
          className={`${inputClass} !w-20 shrink-0`}
          placeholder="$"
          aria-label="Other charge amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <button type="submit" aria-label="Add this charge" className={`${buttonClass.secondary} py-2`} disabled={!ready}>
          Add
        </button>
      </form>
    </div>
  );
}

function Breakdown({ quote, settings }: { quote: Quote; settings: Settings }) {
  const row = "flex justify-between gap-3 py-2 text-[15px]";
  const { costs } = quote;
  return (
    <Section title="How the price adds up">
      <ul>
        {quote.lines.map((l, i) => (
          <li key={`${l.label}-${i}`} className={`${row} border-b border-stone-200`}>
            <div className="min-w-0">
              <p className="text-stone-900">{l.label}</p>
              <p className="text-xs text-stone-500">{l.detail}</p>
            </div>
            <span className="whitespace-nowrap tabular-nums">{moneyRange(l.amount.low, l.amount.high)}</span>
          </li>
        ))}
        {quote.minimumApplied && (
          <li className={`${row} border-b border-stone-200`}>
            <span className="text-stone-600">Raised to your minimum</span>
            <span className="tabular-nums">{money(settings.minimumCharge)}</span>
          </li>
        )}
        <li className={`${row} -mt-px border-t-2 border-stone-900 font-display text-xl font-bold`}>
          <span>Total</span>
          <span className="tabular-nums">{moneyRange(quote.total.low, quote.total.high)}</span>
        </li>
        {quote.tax && (
          <li className={`${row} border-t border-stone-200`}>
            <span>
              <span className="block text-stone-900">With {quote.tax.pct}% sales tax</span>
              <span className="block text-xs text-stone-500">
                {moneyRange(quote.tax.amount.low, quote.tax.amount.high)} tax, which isn&apos;t yours to keep
              </span>
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {moneyRange(quote.total.low + quote.tax.amount.low, quote.total.high + quote.tax.amount.high)}
            </span>
          </li>
        )}
        <li className={`${row} border-t border-stone-200 text-good`}>
          <span>
            <span className="block font-semibold">You keep about</span>
            <span className="block text-[13px]">after dump fees, gas{settings.costs.helpers > 0 ? " and helper pay" : ""}</span>
          </span>
          <span className="font-display text-xl font-bold whitespace-nowrap tabular-nums">{moneyRange(quote.keep.low, quote.keep.high)}</span>
        </li>
      </ul>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-accent">Your costs on this job</summary>
        <ul className="divide-y divide-stone-200 text-[15px]">
          <CostRow label="Dump fees" value={costs.dump} />
          <CostRow label="Gas" value={costs.gas} />
          {settings.costs.helpers > 0 && (
            <CostRow label={settings.costs.helpers === 1 ? "Your helper" : `${settings.costs.helpers} helpers`} value={costs.helpers} />
          )}
        </ul>
        <p className="mt-1 text-xs text-stone-500">Rough numbers from Your costs in My rates.</p>
      </details>
    </Section>
  );
}

function CostRow({ label, value }: { label: string; value: { low: number; high: number } }) {
  return (
    <li className="flex justify-between gap-3 py-1.5">
      <span className="text-stone-700">{label}</span>
      <span className="whitespace-nowrap tabular-nums">{moneyRange(value.low, value.high)}</span>
    </li>
  );
}

/** Keeps the send bar just above the bottom tab bar, safe area included. */
const ABOVE_TAB_BAR = { bottom: "calc(max(env(safe-area-inset-bottom), 10px) + 59px)" };

function SendQuote({
  quote,
  details,
  onDetails,
  allowRange,
  build,
  caption,
  onSent,
}: {
  quote: Quote;
  details: JobDetails;
  onDetails: (d: JobDetails) => void;
  /** Photo quotes can go out as a range; quick quotes are one price. */
  allowRange: boolean;
  /** The text for a style and price, given the quote after any discount and the discount %. */
  build: (style: QuoteStyle, price: number, offer: Quote, discountPct: number) => string;
  /** Under the price in the quick-quote bar. */
  caption?: string;
  onSent: (sentPrice: number | null, total: Range, message: string) => void;
}) {
  const [style, setStyle] = useState<QuoteStyle>(allowRange ? "range" : "single");
  const [price, setPrice] = useState<number | null>(null);
  const [discount, setDiscount] = useState(0);
  // The optional extras stay out of the way until asked for.
  const [more, setMore] = useState(() => details.availability.trim() !== "");
  // Hand edits stick until the generated message changes underneath them.
  const [edit, setEdit] = useState<{ base: string; text: string } | null>(null);

  const pct = Math.min(90, Math.max(0, discount));
  const cut = (n: number) => Math.round(n * (1 - pct / 100));
  const offer: Quote =
    pct > 0 ? { ...quote, total: { low: cut(quote.total.low), high: cut(quote.total.high) }, suggested: cut(quote.suggested) } : quote;
  // A photo quote's own price is set under the price block; a quick quote's is typed here.
  const singlePrice = allowRange ? offer.suggested : (price ?? offer.suggested);
  const hasRange = offer.total.low !== offer.total.high;
  const generated = build(style, singlePrice, offer, pct);
  const message = edit?.base === generated ? edit.text : generated;
  const sent = () => onSent(style === "single" ? singlePrice : null, offer.total, message);
  const withTax = (n: number) => money(n + (quote.tax ? taxOn(n, quote.tax.pct) : 0));
  const name = details.customerName.trim();
  const textLabel = name && details.customerPhone.trim() ? `Text quote to ${name}` : "Text the quote";
  const sendIcon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12l16-8-6 16-3-7-7-1z" />
    </svg>
  );

  return (
    <>
      <Section title="The message" subtitle="Edit anything before sending. Sent quotes are saved under Jobs.">
        <div className="space-y-3">
          {!allowRange && <NumberField label="Price to quote" prefix="$" value={singlePrice} onChange={setPrice} inputMode="numeric" />}
          {more ? (
            <div className="grid grid-cols-[6.5rem_1fr] gap-3">
              <NumberField
                label="Discount"
                suffix="%"
                value={discount}
                format={blankWhenZero}
                parse={parseOptionalNumber}
                onChange={(n) => {
                  setDiscount(n);
                  setPrice(null);
                }}
                inputMode="numeric"
              />
              <TextField
                label="Earliest you can come"
                placeholder="e.g. Tuesday between 1 and 3"
                value={details.availability}
                onChange={(availability) => onDetails({ ...details, availability })}
              />
            </div>
          ) : (
            <button type="button" className={`${linkClass} min-h-11 text-left text-[15px]`} onClick={() => setMore(true)}>
              Add a discount or when you can come
            </button>
          )}
          {pct > 0 && (
            <p className="rounded-md bg-accent-soft px-3 py-2 text-[15px] text-accent-deep">
              {pct}% off: {moneyRange(offer.total.low, offer.total.high)} instead of {moneyRange(quote.total.low, quote.total.high)}
            </p>
          )}
          <TextArea label="Message" value={message} onChange={(text) => setEdit({ base: generated, text })} rows={10} />
        </div>
      </Section>

      {allowRange ? (
        <div
          className="sticky z-10 -mx-4 space-y-2 border-t border-stone-300 bg-white px-4 py-3 shadow-[0_-6px_16px_rgba(20,23,28,0.08)]"
          style={ABOVE_TAB_BAR}
        >
          {hasRange && (
            <Segmented
              label="Quote style"
              value={style}
              onChange={setStyle}
              options={[
                { value: "range", label: "Send the range" },
                { value: "single", label: "Send one price" },
              ]}
            />
          )}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <a className={`${buttonClass.primary} min-h-14 text-lg`} href={smsHref(details.customerPhone, message)} onClick={sent}>
              {sendIcon}
              {textLabel}
            </a>
            <CopyButton
              text={message}
              onCopied={sent}
              icon
              className="flex min-h-14 w-14 items-center justify-center rounded-md border-[1.5px] border-stone-900 bg-white text-stone-900 active:bg-stone-100"
            />
          </div>
        </div>
      ) : (
        <div
          className="sticky z-10 -mx-4 flex items-center justify-between gap-3 bg-accent px-4 py-3 text-white"
          style={ABOVE_TAB_BAR}
          aria-live="polite"
        >
          <div className="min-w-0">
            <p className="font-display text-[38px] leading-none font-extrabold tracking-[-0.02em] tabular-nums">{money(singlePrice)}</p>
            {quote.tax && <p className="mt-0.5 text-[13px] text-white/90">{withTax(singlePrice)} with tax</p>}
            {caption && <p className="mt-0.5 truncate text-[13px] text-white/90">{pct > 0 ? `${pct}% off. ${caption}` : caption}</p>}
          </div>
          <div className="flex shrink-0 gap-2">
            <a className={`${buttonClass.inverse} px-4`} href={smsHref(details.customerPhone, message)} onClick={sent}>
              {sendIcon}
              Text it
            </a>
            <CopyButton
              text={message}
              onCopied={sent}
              icon
              className="flex min-h-12 w-12 items-center justify-center rounded-md border border-white/60 text-white active:bg-white/15"
            />
          </div>
        </div>
      )}
    </>
  );
}
