"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { sendFeedback } from "@/lib/client/feedback";
import { deleteJob, updateJob, useJobs, type JobOutcome, type PaidWith, type SavedJob } from "@/lib/client/jobsStore";
import { saveSettings, useSettings } from "@/lib/client/settingsStore";
import {
  daysBetween,
  FOLLOW_UP_AFTER_DAYS,
  jobKept,
  jobRevenue,
  monthKey,
  monthName,
  monthsWithJobs,
  PAID_WITH,
  quotedPrice,
  quotedPriceText,
  shiftMonth,
  summarizeMonth,
  type JobStatus,
} from "@/lib/jobs/jobs";
import type { JobRating, LearnedModel } from "@/lib/learning/learn";
import { categoryById } from "@/lib/pricing/categories";
import { learnFromOwnQuotes, MIN_QUOTES_TO_LEARN } from "@/lib/pricing/ownLearning";
import {
  buildFollowUpMessage,
  buildOnTheWayMessage,
  buildPriceChangeMessage,
  buildReminderMessage,
  buildThankYouMessage,
  plusTax,
  smsHref,
} from "@/lib/pricing/message";
import type { FlatItem, Settings } from "@/lib/pricing/types";
import {
  blankWhenZero,
  buttonClass,
  linkClass,
  money,
  moneyRange,
  NumberField,
  PageTitle,
  parseOptionalNumber,
  Section,
  Tag,
  TextArea,
  TextField,
} from "./ui";

/** Save the outcome and, if this job was shared, add it to what all owners' quotes learn from. */
function logOutcome(job: SavedJob, outcome: JobOutcome, patch: Partial<SavedJob>) {
  updateJob(job.id, { ...patch, outcome });
  if (job.shared) {
    const { won, rating, actualCubicYards, dumpWeightLbs } = outcome;
    sendFeedback({ id: job.id, outcome: { won, rating, actualCubicYards, dumpWeightLbs } });
  }
}

const NO_OUTCOME = { rating: null, actualCubicYards: null, finalPrice: null, dumpWeightLbs: null };

type Filter = "all" | Exclude<JobStatus, "lost">;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "quoted", label: "Quoted" },
  { value: "booked", label: "Booked" },
  { value: "done", label: "Done" },
];

export function JobsList() {
  const jobs = useJobs();
  const settings = useSettings();
  const [filter, setFilter] = useState<Filter>("all");
  const [finishing, setFinishing] = useState<string | null>(null);
  const [repricing, setRepricing] = useState<string | null>(null);
  const today = useToday();
  const shown = jobs.filter((j) => filter === "all" || j.status === filter);
  const finishingJob = jobs.find((j) => j.id === finishing);
  const repricingJob = jobs.find((j) => j.id === repricing);

  return (
    <div className="space-y-6">
      <PageTitle title="Jobs" />

      <MoneyHero jobs={jobs} />

      <div>
      {jobs.length > 0 && (
        <div role="tablist" aria-label="Show" className="flex gap-5 border-b-2 border-stone-900">
          {FILTERS.map((f) => {
            const count = f.value === "all" ? jobs.length : jobs.filter((j) => j.status === f.value).length;
            return (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={`-mb-0.5 min-h-11 border-b-[4px] font-display text-[17px] font-bold ${
                  filter === f.value ? "border-accent text-stone-900" : "border-transparent text-stone-500"
                }`}
              >
                {f.label} <span className="font-sans text-[13px] font-semibold text-stone-500 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {jobs.length === 0 ? (
        <p className="rounded-md border-[1.5px] border-dashed border-stone-400 px-4 py-6 text-center text-[15px] text-stone-600">
          No quotes yet. They show up here when you text or copy one. Mark them booked, then done, to see what you make each month.
        </p>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-[15px] text-stone-500">Nothing here right now.</p>
      ) : (
        <ul className="divide-y divide-stone-200 border-b border-stone-200">
          {shown.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              settings={settings}
              today={today}
              onFinish={() => setFinishing(job.id)}
              onReprice={() => setRepricing(job.id)}
            />
          ))}
        </ul>
      )}
      </div>

      <YourLearning jobs={jobs} settings={settings} />
      <NetworkLearning settings={settings} />

      {finishingJob && <DoneSheet key={finishingJob.id} job={finishingJob} settings={settings} onClose={() => setFinishing(null)} />}
      {repricingJob && (
        <PriceSheet key={repricingJob.id} job={repricingJob} settings={settings} onClose={() => setRepricing(null)} />
      )}
    </div>
  );
}

const noSubscribe = () => () => {};

/** This month on the phone's clock. Unknown while the page is prerendered, so nothing reads the time then. */
function useThisMonth(): string | null {
  return useSyncExternalStore(noSubscribe, () => monthKey(new Date()), () => null);
}

/** Today on the phone's clock (YYYY-MM-DD), for "3 days with no answer". Unknown while prerendering. */
function useToday(): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    },
    () => null,
  );
}

function MoneyHero({ jobs }: { jobs: SavedJob[] }) {
  const current = useThisMonth();
  const [picked, setPicked] = useState<string | null>(null);
  if (!current) return <section className="h-[236px] rounded-md bg-accent" aria-hidden />;
  const month = picked ?? current;
  const setMonth = setPicked;
  const months = monthsWithJobs(jobs, current);
  const sum = summarizeMonth(jobs, month);
  const arrow = "flex h-11 w-11 items-center justify-center rounded-md border border-white/60 active:bg-white/15 disabled:opacity-35";

  return (
    <section className="rounded-md bg-accent p-5 text-white" aria-label="Money made">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          className={arrow}
          disabled={month <= months[months.length - 1]}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <p className="font-display text-lg font-bold">{monthName(month)}</p>
        <button type="button" aria-label="Next month" className={arrow} disabled={month >= current} onClick={() => setMonth(shiftMonth(month, 1))}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>
      <div className="mt-3 text-center">
        <p className="font-display text-[56px] leading-none font-extrabold tracking-[-0.02em] tabular-nums">{money(sum.made)}</p>
        <p className="mt-1.5 text-[15px] text-white/90">
          {sum.jobs === 0 ? "No jobs marked done yet" : `made from ${sum.jobs} job${sum.jobs === 1 ? "" : "s"}`}
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-white/30 border-t border-white/30 pt-3 text-center">
        <Stat label="You kept" value={money(sum.kept)} />
        <Stat label="Dump fees" value={money(sum.dumpFees)} />
        <Stat label={sum.bookedJobs === 1 ? "1 booked" : `${sum.bookedJobs} booked`} value={money(sum.booked)} />
      </dl>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-2">
      <dt className="text-[13px] text-white/85">{label}</dt>
      <dd className="font-display text-[22px] leading-tight font-bold tabular-nums">{value}</dd>
    </div>
  );
}

const STATUS: Record<JobStatus, { label: string; tone: "neutral" | "accent" | "good" | "muted" }> = {
  quoted: { label: "Quoted", tone: "neutral" },
  booked: { label: "Booked", tone: "accent" },
  done: { label: "Done", tone: "good" },
  lost: { label: "Didn't book", tone: "muted" },
};

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dayDate = (ymd: string) =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

function JobCard({
  job,
  settings,
  today,
  onFinish,
  onReprice,
}: {
  job: SavedJob;
  settings: Settings;
  today: string | null;
  onFinish: () => void;
  onReprice: () => void;
}) {
  const status = STATUS[job.status];
  const price = job.status === "done" ? money(jobRevenue(job)) : job.sentPrice !== null ? money(job.sentPrice) : moneyRange(job.priceLow, job.priceHigh);
  const paidLabel = PAID_WITH.find((p) => p.value === job.paidWith)?.label;
  const when =
    job.status === "done" && job.doneAt
      ? `Done ${shortDate(job.doneAt)}${job.paidWith ? (job.paidWith === "unpaid" ? ", not paid yet" : `, paid by ${paidLabel?.toLowerCase()}`) : ""}`
      : job.status === "booked" && job.jobDate
        ? `Booked for ${dayDate(job.jobDate)}${job.arrival.trim() ? `, ${job.arrival.trim()}` : ""}`
        : `Quoted ${shortDate(job.createdAt)}${job.status === "quoted" && job.followedUpAt ? `, followed up ${shortDate(job.followedUpAt)}` : ""}`;
  // Days since the quote went out, or since the last nudge.
  const quietDays = job.status === "quoted" && today ? daysBetween(job.followedUpAt ?? job.createdAt, `${today}T12:00:00`) : 0;
  const followUp = buildFollowUpMessage(settings, job.customerName, quotedPriceText(job));
  const reminder = buildReminderMessage(settings, job.customerName, job.jobDate ? dayDate(job.jobDate) : null, job.arrival);
  const textLink = `${linkClass} inline-flex min-h-11 items-center text-[15px]`;
  const field = "mt-1 block min-h-11 w-full min-w-0 rounded-md border border-stone-400 bg-white px-3 text-base font-normal text-stone-900 placeholder:text-stone-500";
  const thanks = buildThankYouMessage(settings, job.customerName, jobRevenue(job), job.paidWith !== null && job.paidWith !== "unpaid");
  const primary = "inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-3 font-display text-base font-bold text-white active:bg-accent-deep";
  const secondary = "inline-flex min-h-11 items-center justify-center rounded-md border-[1.5px] border-stone-900 bg-white px-3 font-display text-base font-bold text-stone-900 active:bg-stone-100";

  return (
    <li className={`py-4 ${job.status === "lost" ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg leading-tight font-bold text-stone-900">{job.customerName || "Customer"}</p>
          <p className="mt-0.5 line-clamp-2 text-sm text-stone-600">{job.summary}</p>
          <p className="mt-0.5 text-sm text-stone-500">{when}</p>
          {job.addedOnSite && <p className="mt-0.5 text-sm text-stone-600">Added on site: {job.addedOnSite}</p>}
          {job.priceReason && job.aiPrice !== null && (
            <p className="mt-0.5 text-sm text-stone-600">
              HaulCalc said {money(job.aiPrice)}. Your note: {job.priceReason}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className="font-display text-lg leading-tight font-bold tabular-nums">{price}</p>
          <Tag tone={status.tone}>{status.label}</Tag>
        </div>
      </div>

      {job.status === "booked" && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block min-w-0 text-[13px] font-semibold text-stone-700">
            Job day
            <input
              type="date"
              value={job.jobDate ?? ""}
              onChange={(e) => updateJob(job.id, { jobDate: e.target.value || null })}
              className={field}
            />
          </label>
          <label className="block min-w-0 text-[13px] font-semibold text-stone-700">
            Arrival window
            <input
              type="text"
              value={job.arrival}
              placeholder="e.g. 1 to 3 pm"
              onChange={(e) => updateJob(job.id, { arrival: e.target.value })}
              className={field}
            />
          </label>
        </div>
      )}

      <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
        {job.status === "quoted" && (
          <>
            <button type="button" className={primary} onClick={() => updateJob(job.id, { status: "booked" })}>
              They booked
            </button>
            <button
              type="button"
              className={secondary}
              onClick={() => logOutcome(job, { won: false, ...NO_OUTCOME }, { status: "lost" })}
            >
              Didn&apos;t book
            </button>
          </>
        )}
        {job.status === "booked" && (
          <>
            <button type="button" className={primary} onClick={onFinish}>
              Mark done
            </button>
            <button
              type="button"
              className={secondary}
              onClick={() => logOutcome(job, { won: false, ...NO_OUTCOME }, { status: "lost", jobDate: null })}
            >
              Didn&apos;t happen
            </button>
          </>
        )}
        {job.status === "done" && (
          <>
            <a className={primary} href={smsHref(job.customerPhone, thanks)}>
              Send thank-you
            </a>
            <button type="button" className={secondary} onClick={onFinish}>
              Edit
            </button>
          </>
        )}
        {job.status === "lost" && (
          <button
            type="button"
            className={`${secondary} col-span-2`}
            onClick={() => updateJob(job.id, { status: "quoted", outcome: null })}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          aria-label={`Delete ${job.customerName || "this"} job`}
          className="flex min-h-11 w-11 items-center justify-center rounded-md text-stone-500 active:bg-stone-100"
          onClick={() => {
            if (window.confirm("Delete this job?")) deleteJob(job.id);
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
          </svg>
        </button>
      </div>

      {job.status === "quoted" && (
        <div className="mt-1 flex flex-wrap items-center gap-x-4">
          <a
            className={textLink}
            href={smsHref(job.customerPhone, followUp)}
            onClick={() => updateJob(job.id, { followedUpAt: new Date().toISOString() })}
          >
            Send a follow-up
          </a>
          {quietDays >= FOLLOW_UP_AFTER_DAYS && <span className="text-sm text-stone-600">{quietDays} days with no answer</span>}
        </div>
      )}
      {job.status === "booked" && (
        <div className="mt-1 flex flex-wrap gap-x-6">
          <a className={textLink} href={smsHref(job.customerPhone, reminder)}>
            Text a reminder
          </a>
          <a className={textLink} href={smsHref(job.customerPhone, buildOnTheWayMessage(settings, job.customerName))}>
            Text &quot;on our way&quot;
          </a>
          <button type="button" className={textLink} onClick={onReprice}>
            Change the price
          </button>
        </div>
      )}
      {job.message && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-bold text-stone-600">
            The quote you sent
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="transition group-open:rotate-180" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <p className="mb-1 rounded-md bg-stone-100 px-3 py-2.5 text-sm leading-snug whitespace-pre-wrap text-stone-800">{job.message}</p>
        </details>
      )}
    </li>
  );
}

const SIZE_RATINGS: { value: JobRating; label: string }[] = [
  { value: "smaller", label: "Smaller" },
  { value: "about_right", label: "About right" },
  { value: "bigger", label: "Bigger" },
];

/** After the job: what you charged, how you were paid, the dump fee, and (for photo quotes) how big it really was. */
function DoneSheet({ job, settings, onClose }: { job: SavedJob; settings: Settings; onClose: () => void }) {
  const [price, setPrice] = useState(job.finalPrice ?? quotedPrice(job));
  const [paidWith, setPaidWith] = useState<PaidWith | null>(job.paidWith);
  const [dumpFee, setDumpFee] = useState<number | null>(job.dumpFeePaid);
  const [rating, setRating] = useState<JobRating | null>(job.outcome?.rating ?? null);
  const kept = jobKept(job, price, dumpFee);

  function save() {
    logOutcome(
      job,
      { won: true, rating, actualCubicYards: null, finalPrice: price, dumpWeightLbs: null },
      {
        status: "done",
        doneAt: job.doneAt ?? new Date().toISOString(),
        finalPrice: price,
        paidWith,
        dumpFeePaid: dumpFee,
      },
    );
    onClose();
  }

  const chip = (on: boolean) =>
    `min-h-12 rounded-md px-1 font-display text-base font-bold ${on ? "bg-stone-900 text-white" : "border border-stone-400 bg-white text-stone-800"}`;

  return (
    <Sheet title={`Job done: ${job.customerName || "customer"}`} onClose={onClose}>
          <NumberField
            big
            label="What did you charge?"
            prefix="$"
            value={price}
            onChange={setPrice}
            inputMode="numeric"
            hint={`You quoted ${quotedPriceText(job)}${plusTax(settings)}`}
          />

          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-stone-700">Paid with</p>
            <div role="radiogroup" aria-label="Paid with" className="grid grid-cols-4 gap-1.5">
              {PAID_WITH.map((p) => (
                <button key={p.value} type="button" role="radio" aria-checked={paidWith === p.value} onClick={() => setPaidWith(p.value)} className={chip(paidWith === p.value)}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <NumberField
            label="Dump fee you paid"
            prefix="$"
            value={dumpFee ?? 0}
            format={blankWhenZero}
            parse={parseOptionalNumber}
            onChange={(n) => setDumpFee(n > 0 ? n : null)}
            hint={`Optional. Leave it blank to use your rough ${money(job.estCosts.dump)}.`}
          />

          {job.source === "photos" && (
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-stone-700">How big was it, compared to the quote?</p>
              <div role="radiogroup" aria-label="Size compared to the quote" className="grid grid-cols-3 gap-1.5">
                {SIZE_RATINGS.map((r) => (
                  <button key={r.value} type="button" role="radio" aria-checked={rating === r.value} onClick={() => setRating(r.value)} className={chip(rating === r.value)}>
                    {r.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-stone-500">Optional. This is how estimates get better.</p>
            </div>
          )}

          <button type="button" className={`${buttonClass.primary} min-h-14 w-full text-lg`} onClick={save}>
            Save. You kept about {money(kept)}
          </button>
    </Sheet>
  );
}

/** A panel that slides up over the list for one job. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-stone-900/50" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-lg bg-white px-4 pt-3 pb-[max(env(safe-area-inset-bottom),20px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-stone-300" aria-hidden />
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-[28px] leading-none font-extrabold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mt-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md active:bg-stone-100">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="mt-4 space-y-5">{children}</div>
      </section>
    </div>
  );
}

/** "Couch" reads wrong mid-sentence; "TV" should stay as is. */
const midSentence = (name: string) => (/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

/**
 * At the door, before loading: settle the final price, add what wasn't in the
 * quote, and text it for a yes. Add-ons done for free are where jobs lose money.
 */
function PriceSheet({ job, settings, onClose }: { job: SavedJob; settings: Settings; onClose: () => void }) {
  const [base, setBase] = useState(quotedPrice(job));
  const [added, setAdded] = useState("");
  const [extra, setExtra] = useState(0);
  // Hand edits stick until the generated text changes underneath them.
  const [edit, setEdit] = useState<{ base: string; text: string } | null>(null);
  const total = base + extra;
  const generated = buildPriceChangeMessage(settings, job.customerName, total, added);
  const message = edit?.base === generated ? edit.text : generated;

  const addItem = (item: FlatItem) => {
    setAdded((a) => (a.trim() ? `${a.trim()}, ${midSentence(item.name)}` : midSentence(item.name)));
    setExtra((e) => e + item.price);
  };
  const save = () => {
    updateJob(job.id, { sentPrice: total, addedOnSite: [job.addedOnSite, added.trim()].filter(Boolean).join(", ") });
    onClose();
  };

  return (
    <Sheet title={`Price on site: ${job.customerName || "customer"}`} onClose={onClose}>
      <NumberField
        big
        label="Price for what you quoted"
        prefix="$"
        value={base}
        onChange={setBase}
        inputMode="numeric"
        hint={`You quoted ${quotedPriceText(job)}${plusTax(settings)}`}
      />

      <div>
        <p className="text-[15px] font-semibold text-stone-900">More to take than you quoted?</p>
        {settings.flatItems.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {settings.flatItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="min-h-11 rounded-md border border-stone-400 bg-white px-2.5 text-[15px] font-semibold text-stone-900 active:bg-stone-100"
                onClick={() => addItem(item)}
              >
                {item.name} <span className="font-normal text-stone-500 tabular-nums">+{money(item.price)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-3 grid grid-cols-[1fr_7rem] gap-3">
          <TextField label="What's added" placeholder="e.g. the shed" value={added} onChange={setAdded} />
          <NumberField
            label="Add to the price"
            prefix="$"
            value={extra}
            format={blankWhenZero}
            parse={parseOptionalNumber}
            onChange={setExtra}
            inputMode="numeric"
          />
        </div>
      </div>

      <p className="flex items-baseline justify-between gap-3 border-t-2 border-stone-900 pt-2 font-display text-2xl font-bold">
        <span>{extra > 0 ? "New total" : "Final price"}</span>
        <span className="tabular-nums">
          {money(total)}
          {plusTax(settings) && <span className="font-sans text-sm font-normal text-stone-500"> plus tax</span>}
        </span>
      </p>

      <TextArea label="Text for their OK" value={message} onChange={(text) => setEdit({ base: generated, text })} rows={4} />

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <a className={`${buttonClass.primary} min-h-14 text-lg`} href={smsHref(job.customerPhone, message)} onClick={save}>
          Text it for their OK
        </a>
        <button type="button" className={`${buttonClass.secondary} min-h-14`} onClick={save}>
          Just save
        </button>
      </div>
    </Sheet>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

/** What HaulCalc has picked up from the owner's own quotes, in plain words. */
function YourLearning({ jobs, settings }: { jobs: SavedJob[]; settings: Settings }) {
  const learned = learnFromOwnQuotes(jobs);
  if (learned.quotes === 0 || !settings.learning.fromMyQuotes) return null;
  const { sizePct, pricePct } = learned;
  const found = [
    sizePct ? `you size loads about ${Math.abs(sizePct)}% ${sizePct > 0 ? "bigger" : "smaller"} than the AI does` : "",
    pricePct ? `you charge about ${Math.abs(pricePct)}% ${pricePct > 0 ? "more" : "less"} than the calculator` : "",
  ].filter(Boolean);

  return (
    <Section title="Learning how you price">
      <div className="space-y-2 text-[15px] text-stone-700">
        {learned.quotes < MIN_QUOTES_TO_LEARN ? (
          <p>
            {learned.quotes} of {MIN_QUOTES_TO_LEARN} photo quotes sent. After {MIN_QUOTES_TO_LEARN}, new quotes start where you&apos;d
            price them.
          </p>
        ) : found.length === 0 ? (
          <p>From your last {learned.quotes} photo quotes, you price about where HaulCalc does, so nothing is adjusted.</p>
        ) : (
          <p>
            From your last {learned.quotes} photo quotes, {found.join(" and ")}. New quotes start there.
          </p>
        )}
        {settings.calibrationPct !== null && (
          <p>
            Load sizes use the {signed(settings.calibrationPct)}% correction you typed in My rates.{" "}
            <button type="button" className={linkClass} onClick={() => saveSettings({ ...settings, calibrationPct: null })}>
              Use what my quotes show instead
            </button>
          </p>
        )}
        <p className="text-xs text-stone-500">
          It compares what it would have quoted with what you sent, and reads your reasons with your next photos. You can switch
          this off under More settings in My rates.
        </p>
      </div>
    </Section>
  );
}

type NetworkState = (LearnedModel & { enabled: boolean }) | null;

function NetworkLearning({ settings }: { settings: Settings }) {
  const [model, setModel] = useState<NetworkState>(null);
  useEffect(() => {
    fetch("/api/learning")
      .then((r) => (r.ok ? r.json() : null))
      .then(setModel)
      .catch(() => setModel(null));
  }, []);

  const scopes = Object.entries(model?.scopeCalibration ?? {});
  // Nothing to show until there's something learned.
  if (!model?.enabled || (model.items.length === 0 && scopes.length === 0)) return null;

  // Small differences are noise; the prompt skips them too.
  const corrected = model.items.filter((i) => Math.abs(i.biasPct) >= 5);
  const confirmed = model.items.length - corrected.length;
  const scopeLabel = { few_items: "Single items", single_area: "One room or pile", multi_area: "Multi-room cleanouts" };
  return (
    <Section
      title="Learning from all owners"
      subtitle={`${plural(model.jobs, "quote")} from ${plural(model.owners, "owner")} so far.`}
    >
      <div className="space-y-3 text-[15px] text-stone-700">
        {model.items.length > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-stone-500">Item sizes owners corrected</p>
            {corrected.length > 0 ? (
              <ul className="mt-1 divide-y divide-stone-200">
                {corrected.slice(0, 8).map((i) => (
                  <li key={i.category} className="flex justify-between gap-3 py-1.5">
                    <span>{categoryById(i.category).label}</span>
                    <span className="text-right text-stone-500 tabular-nums">
                      {i.perUnitCubicYards !== null && `${i.perUnitCubicYards} yd³ each, `}
                      AI was {Math.abs(i.biasPct)}% {i.biasPct > 0 ? "low" : "high"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1">No consistent corrections yet.</p>
            )}
            {confirmed > 0 && (
              <p className="mt-1 text-xs text-stone-500">
                {confirmed} other item type{confirmed > 1 ? "s" : ""} confirmed about right.
              </p>
            )}
          </div>
        )}
        {scopes.length > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-stone-500">Whole-job correction</p>
            <ul className="mt-1 divide-y divide-stone-200">
              {scopes.map(([scope, c]) => (
                <li key={scope} className="flex justify-between gap-3 py-1.5">
                  <span>{scopeLabel[scope as keyof typeof scopeLabel]}</span>
                  <span className="text-stone-500 tabular-nums">
                    {c!.pct > 0 ? "+" : ""}
                    {c!.pct}% from {c!.owners} owners
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-stone-500">
          {settings.learning.useNetwork
            ? "New quotes use these automatically. Item sizes go into the AI's instructions; whole-job corrections adjust the range."
            : "You've turned this off in My rates, so your quotes don't use it."}
        </p>
      </div>
    </Section>
  );
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
