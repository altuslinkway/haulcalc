"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { MAX_RATE_CARD_PHOTOS } from "@/lib/ai/limits";
import type { RateCard } from "@/lib/ai/schemas";
import { postJson } from "@/lib/client/api";
import { preparePhoto } from "@/lib/client/photos";
import { readJobs, replaceJobs } from "@/lib/client/jobsStore";
import { readSettings, saveSettings, useSettings } from "@/lib/client/settingsStore";
import { backupFileName, makeBackup, parseBackup } from "@/lib/jobs/backup";
import { DEFAULT_SETTINGS, TRAILERS } from "@/lib/pricing/defaults";
import { LOAD_SIZES } from "@/lib/pricing/engine";
import { applyRateCard, freshId } from "@/lib/pricing/rateCard";
import { CONTACT_EMAIL } from "@/lib/site";
import type { Settings, TrailerPreset } from "@/lib/pricing/types";
import {
  blankWhenZero,
  buttonClass,
  inputClass,
  linkClass,
  money,
  NumberField,
  PageTitle,
  parseOptionalNumber,
  Section,
  Select,
  Stepper,
  TextArea,
  TextField,
  Toggle,
} from "./ui";

type Update = (fn: (draft: Settings) => void) => void;

const TRAILER_OPTIONS: { value: TrailerPreset; label: string }[] = [
  ...TRAILERS.map((t) => ({ value: t.id, label: t.label })),
  { value: "custom", label: "Something else" },
];

export function SettingsForm() {
  const settings = useSettings();
  const update: Update = (fn) => {
    const next = structuredClone(settings);
    fn(next);
    saveSettings(next);
  };
  const { extras, costs } = settings;

  return (
    <div className="space-y-6">
      <div>
        <PageTitle title="My rates" />
        <p className="mt-1 text-sm text-stone-500">Saved on this phone as you type.</p>
      </div>

      <RateCardImport settings={settings} />

      <Section title="Load prices" subtitle="What you charge for part of your trailer. Sizes in between are priced in between.">
        <div className="grid grid-cols-2 gap-2.5">
          {LOAD_SIZES.map((size) => (
            <NumberField
              key={size.key}
              big
              label={`${size.label} load`}
              prefix="$"
              value={settings.loadPrices[size.key]}
              onChange={(v) => update((s) => void (s.loadPrices[size.key] = v))}
            />
          ))}
        </div>
        {LOAD_SIZES.some((size, i) => i > 0 && settings.loadPrices[size.key] < settings.loadPrices[LOAD_SIZES[i - 1].key]) && (
          <p className="mt-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[15px] text-warn">
            A bigger load is priced lower than a smaller one. Quotes use the higher price until you fix it.
          </p>
        )}
        <div className="mt-3">
          <NumberField
            label="Minimum charge"
            prefix="$"
            hint="The least any job costs, like a single small item."
            value={settings.minimumCharge}
            onChange={(v) => update((s) => void (s.minimumCharge = v))}
          />
        </div>
        <div className="mt-3 space-y-3">
          <Select
            label="Your trailer or truck"
            value={settings.trailer.preset}
            options={TRAILER_OPTIONS}
            hint={settings.trailer.preset === "custom" ? undefined : `Holds about ${settings.trailer.cubicYards} cubic yards.`}
            onChange={(v) =>
              update((s) => {
                const preset = TRAILERS.find((t) => t.id === v);
                s.trailer = preset ? { preset: v, cubicYards: preset.cubicYards, payloadLbs: preset.payloadLbs } : { ...s.trailer, preset: v };
              })
            }
          />
          {settings.trailer.preset === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <NumberField
                label="Holds"
                suffix="yd³"
                hint="Length × width × height in feet, ÷ 27."
                value={settings.trailer.cubicYards}
                onChange={(v) => update((s) => void (s.trailer.cubicYards = v))}
              />
              <NumberField
                label="Weight limit"
                suffix="lbs"
                value={settings.trailer.payloadLbs}
                onChange={(v) => update((s) => void (s.trailer.payloadLbs = v))}
              />
            </div>
          )}
        </div>
      </Section>

      <FlatItems settings={settings} update={update} />

      <Section title="Extra charges" subtitle="Added to the price when they apply.">
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Free travel"
            suffix="miles"
            value={extras.freeMiles}
            onChange={(v) => update((s) => void (s.extras.freeMiles = v))}
          />
          <NumberField
            label="Then per mile"
            prefix="$"
            value={extras.perMile}
            onChange={(v) => update((s) => void (s.extras.perMile = v))}
          />
          <NumberField
            label="Stairs, per flight"
            prefix="$"
            value={extras.stairsPerFlight}
            onChange={(v) => update((s) => void (s.extras.stairsPerFlight = v))}
          />
          <NumberField
            label="Heavy loads, per ton"
            prefix="$"
            value={extras.heavyPerTon}
            onChange={(v) => update((s) => void (s.extras.heavyPerTon = v))}
          />
          <NumberField
            label="Curbside discount"
            suffix="% off"
            value={extras.curbsidePct}
            onChange={(v) => update((s) => void (s.extras.curbsidePct = Math.min(90, v)))}
          />
        </div>
        <p className="mt-2 text-xs text-stone-500">
          Heavy loads are concrete, dirt, shingles and the like. Normal junk weight is included in your load prices.
        </p>
      </Section>

      <Section title="Your costs" subtitle="Rough numbers, so each quote shows what you'd keep.">
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Dump fee, per ton"
            prefix="$"
            value={costs.dumpFeePerTon}
            onChange={(v) => update((s) => void (s.costs.dumpFeePerTon = v))}
          />
          <NumberField
            label="Gas, per mile"
            prefix="$"
            value={costs.gasPerMile}
            onChange={(v) => update((s) => void (s.costs.gasPerMile = v))}
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-stone-700">Helpers you pay</p>
            <p className="text-xs text-stone-500">Not counting yourself.</p>
          </div>
          <Stepper label="helpers" value={costs.helpers} onChange={(v) => update((s) => void (s.costs.helpers = v))} />
        </div>
        {costs.helpers > 0 && (
          <div className="mt-3">
            <NumberField
              label="Helper pay, per hour"
              prefix="$"
              value={costs.helperPerHour}
              onChange={(v) => update((s) => void (s.costs.helperPerHour = v))}
            />
          </div>
        )}
      </Section>

      <Section>
        <ListEditor
          title="Questions for every customer"
          subtitle="Sent with every photo request (Ask for photos on the Quote screen)."
          items={settings.standardQuestions}
          placeholder="Add a question"
          onChange={(items) => update((s) => void (s.standardQuestions = items))}
        />
      </Section>

      <Section title="On every quote" subtitle="What customers ask next, answered in the text you send.">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Quote is good for"
              suffix="days"
              value={settings.quoteValidDays}
              format={blankWhenZero}
              parse={parseOptionalNumber}
              inputMode="numeric"
              onChange={(v) => update((s) => void (s.quoteValidDays = Math.min(365, Math.round(v))))}
              hint="Blank leaves it out."
            />
            <NumberField
              label="Sales tax"
              suffix="%"
              value={settings.taxPct}
              format={blankWhenZero}
              parse={parseOptionalNumber}
              onChange={(v) => update((s) => void (s.taxPct = Math.min(25, v)))}
              hint="Only if your state taxes hauling."
            />
          </div>
          <TextField
            label="How customers can pay you"
            placeholder="e.g. cash or Venmo @joes-hauling"
            hint="Goes in the quote and in the thank-you text."
            value={settings.paymentInfo}
            onChange={(v) => update((s) => void (s.paymentInfo = v))}
          />
          <TextArea
            label="Your own line"
            placeholder="e.g. Licensed and insured. Free to reschedule with a day's notice."
            hint="Added to every quote. Leave it blank for none."
            rows={2}
            value={settings.quoteNote}
            onChange={(v) => update((s) => void (s.quoteNote = v))}
          />
        </div>
      </Section>

      <Section title="After the job" subtitle="Goes in the thank-you text you send when a job's done.">
        <div className="space-y-3">
          <TextField
            label="Your review link"
            hint="Your Google Business review link. More reviews, more calls."
            placeholder="e.g. https://g.page/r/…"
            value={settings.reviewLink}
            onChange={(v) => update((s) => void (s.reviewLink = v))}
          />
        </div>
      </Section>

      <Backup />

      <details className="group border-y-2 border-stone-900">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between font-display text-xl font-bold">
          More settings
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="transition group-open:rotate-180" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <div className="space-y-6 pt-1 pb-5">
          <TextField
            label="Business name"
            hint="Used to sign the quotes you text customers."
            value={settings.businessName}
            onChange={(v) => update((s) => void (s.businessName = v))}
          />

          <ListEditor
            title="Items you won't take"
            subtitle="Spotted in photos so you can warn the customer."
            items={settings.prohibitedItems}
            placeholder="Add an item, like tires"
            chips
            onChange={(items) => update((s) => void (s.prohibitedItems = items))}
          />

          <Learning settings={settings} update={update} />

          <button
            type="button"
            className={`${buttonClass.secondary} w-full`}
            onClick={() => {
              if (window.confirm("Reset all your rates and costs to the defaults?")) saveSettings(DEFAULT_SETTINGS);
            }}
          >
            Reset to defaults
          </button>
        </div>
      </details>

      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
        <Link href="/privacy" className="underline underline-offset-2">
          Privacy
        </Link>
        <Link href="/terms" className="underline underline-offset-2">
          Terms
        </Link>
        {CONTACT_EMAIL && (
          <a href={`mailto:${CONTACT_EMAIL}?subject=HaulCalc%20feedback`} className="underline underline-offset-2">
            Send feedback
          </a>
        )}
      </p>
    </div>
  );
}

/** Everything lives on this phone, so owners can save a copy and load it elsewhere. */
function Backup() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  function download() {
    const blob = new Blob([JSON.stringify(makeBackup(readSettings(), readJobs()), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName();
    a.click();
    URL.revokeObjectURL(url);
    setNote({ ok: true, text: "Saved. Keep the file somewhere safe, like your email or cloud drive." });
  }

  async function restore(files: FileList | null) {
    const file = files?.[0];
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    try {
      const { settings, jobs } = parseBackup(await file.text());
      if (!window.confirm(`Replace your rates and jobs on this phone with the backup (${jobs.length} jobs)?`)) return;
      saveSettings(settings);
      replaceJobs(jobs);
      setNote({ ok: true, text: `Restored your rates and ${jobs.length} jobs.` });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Couldn't read that file." });
    }
  }

  return (
    <Section title="Back up your data" subtitle="Your rates and jobs are saved on this phone only. Save a copy to move phones or start fresh.">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={buttonClass.secondary} onClick={download}>
          Save a backup
        </button>
        <button type="button" className={buttonClass.secondary} onClick={() => fileInput.current?.click()}>
          Restore
        </button>
      </div>
      <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={(e) => restore(e.target.files)} />
      {note && <p className={`mt-2 text-sm ${note.ok ? "text-[#14532d]" : "text-red-700"}`}>{note.text}</p>}
    </Section>
  );
}

function FlatItems({ settings, update }: { settings: Settings; update: Update }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const add = () => {
    const n = name.trim();
    const p = Number(price.replace(/[$,\s]/g, ""));
    if (!n || !Number.isFinite(p) || p < 0) return;
    update((s) => void s.flatItems.push({ id: freshId(n, s.flatItems.map((i) => i.id)), name: n, price: Math.round(p) }));
    setName("");
    setPrice("");
  };

  return (
    <Section title="Flat-rate items" subtitle="One set price whatever the load, like $50 for a TV. Their space isn't charged again.">
      <ul className="space-y-2">
        {settings.flatItems.map((item, i) => (
          <li key={item.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={`Item ${i + 1}`}
                hideLabel
                value={item.name}
                onChange={(v) => update((s) => void (s.flatItems[i].name = v))}
              />
            </div>
            <div className="w-24 shrink-0">
              <NumberField
                label={`${item.name || `Item ${i + 1}`} price`}
                hideLabel
                prefix="$"
                value={item.price}
                onChange={(v) => update((s) => void (s.flatItems[i].price = v))}
              />
            </div>
            <button
              type="button"
              aria-label={`Remove ${item.name || "item"}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-stone-500 active:bg-stone-100"
              onClick={() => update((s) => void s.flatItems.splice(i, 1))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex items-center gap-2 border-t border-stone-200 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className={`${inputClass} flex-1`}
          placeholder="New item, like batteries"
          aria-label="New item name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className={`${inputClass} !w-20 shrink-0`}
          placeholder="$"
          aria-label="New item price"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <button type="submit" className={`${buttonClass.secondary} py-2`} disabled={!name.trim() || !price.trim()}>
          Add
        </button>
      </form>
    </Section>
  );
}

function Learning({ settings, update }: { settings: Settings; update: Update }) {
  return (
    <div>
      <h3 className="font-display text-lg font-bold">Getting smarter</h3>
      <p className="text-sm text-stone-500">Every corrected quote and rated job makes estimates better, for you and every owner.</p>
      <div className="mt-1 divide-y divide-stone-200">
        <Toggle
          label="Share my corrections"
          hint="Item types, sizes and how jobs turned out. Never photos, names, addresses or prices."
          checked={settings.learning.shareData}
          onChange={(v) => update((s) => void (s.learning.shareData = v))}
        />
        <Toggle
          label="Use what all owners have learned"
          hint="Better sizes for the AI, and a correction for how far off similar jobs have run."
          checked={settings.learning.useNetwork}
          onChange={(v) => update((s) => void (s.learning.useNetwork = v))}
        />
        <Toggle
          label="Learn from my own quotes"
          hint="When you size or price a job differently, later quotes start closer to you. Your reasons are read with your next photos."
          checked={settings.learning.fromMyQuotes}
          onChange={(v) => update((s) => void (s.learning.fromMyQuotes = v))}
        />
      </div>
      <div className="mt-2">
        {settings.calibrationPct === null ? (
          <p className="text-sm text-stone-600">
            Want to fix the load-size correction yourself?{" "}
            <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => update((s) => void (s.calibrationPct = 0))}>
              Set it myself
            </button>
          </p>
        ) : (
          <div className="space-y-1">
            <NumberField
              label="My own correction"
              suffix="%"
              value={settings.calibrationPct}
              parse={parseSigned}
              inputMode="text"
              onChange={(v) => update((s) => void (s.calibrationPct = v))}
              hint="+10 means your jobs run 10% bigger than the AI guesses. Clear it to go back to what's been learned."
            />
            <button type="button" className={`min-h-11 text-sm ${linkClass}`} onClick={() => update((s) => void (s.calibrationPct = null))}>
              Clear it
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function parseSigned(text: string): number | null {
  const n = Number(text.replace(/[%\s+]/g, ""));
  return text.trim() !== "" && text.trim() !== "-" && Number.isFinite(n) ? n : null;
}

function ListEditor({
  title,
  subtitle,
  items,
  placeholder,
  chips = false,
  onChange,
}: {
  title: string;
  subtitle: string;
  items: string[];
  placeholder: string;
  chips?: boolean;
  onChange: (items: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...items, v]);
    setDraft("");
  };
  return (
    <div>
      <h3 className="font-display text-lg font-bold">{title}</h3>
      <p className="mb-2 text-sm text-stone-500">{subtitle}</p>
      <ul className={chips ? "flex flex-wrap gap-1.5" : "divide-y divide-stone-200"}>
        {items.map((item, i) => (
          <li
            key={`${item}-${i}`}
            className={
              chips
                ? "flex items-center gap-0.5 rounded-md border border-stone-300 py-0.5 pr-0.5 pl-2.5 text-[15px] text-stone-800"
                : "flex items-center justify-between gap-3 py-1.5 text-[15px] text-stone-800"
            }
          >
            {item}
            <button
              type="button"
              aria-label={`Remove ${item}`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-stone-500 active:bg-stone-100"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className={inputClass}
          placeholder={placeholder}
          aria-label={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className={`${buttonClass.secondary} py-2`}>
          Add
        </button>
      </form>
    </div>
  );
}

function RateCardImport({ settings }: { settings: Settings }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<RateCard | null>(null);

  async function read(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setCard(null);
    setBusy(true);
    try {
      const photos = await Promise.all(Array.from(files).slice(0, MAX_RATE_CARD_PHOTOS).map(preparePhoto));
      const res = await postJson<{ rateCard: RateCard }>("/api/rate-card", {
        photos: photos.map(({ mediaType, data }) => ({ mediaType, data })),
      });
      setCard(res.rateCard);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read the rate card.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const next = card ? applyRateCard(settings, card) : null;
  const onCard = card
    ? { quarter: card.quarter_load, half: card.half_load, threeQuarter: card.three_quarter_load, full: card.full_load }
    : null;

  return (
    <section className="rounded-md border-[1.5px] border-dashed border-stone-500 p-4">
      <h2 className="font-display text-xl leading-tight font-bold">Have a rate card?</h2>
      <p className="mt-0.5 mb-3 text-[15px] text-stone-600">
        Snap your price sheet, trailer sign or flyer and we&apos;ll fill your prices in. You check them before anything is saved.
      </p>
      <button type="button" className={`${buttonClass.primary} w-full`} disabled={busy} onClick={() => fileInput.current?.click()}>
        {busy ? "Reading your rate card…" : "Upload rate card photos"}
      </button>
      <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => read(e.target.files)} />
      {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {card && next && onCard && (
        <div className="mt-4 space-y-3 border-t-2 border-stone-900 pt-3 text-[15px] text-stone-900">
          <p className="font-display text-lg font-bold">From your card</p>
          <ul className="space-y-0.5">
            {LOAD_SIZES.map((size) => (
              <li key={size.key} className="flex justify-between gap-2">
                <span>
                  {size.label} load
                  {onCard[size.key] == null && <span className="text-stone-500"> (not on the card, estimated)</span>}
                </span>
                <span className="tabular-nums">{money(next.loadPrices[size.key])}</span>
              </li>
            ))}
            <li className="flex justify-between gap-2">
              <span>Minimum charge</span>
              <span className="tabular-nums">{money(next.minimumCharge)}</span>
            </li>
          </ul>
          {card.items.length > 0 && (
            <ul className="space-y-0.5 border-t border-stone-200 pt-2">
              {next.flatItems.map((i) => (
                <li key={i.id} className="flex justify-between gap-2">
                  <span>{i.name}</span>
                  <span className="tabular-nums">{money(i.price)}</span>
                </li>
              ))}
            </ul>
          )}
          {card.prohibited_items.length > 0 && (
            <p>
              <span className="font-medium">Won&apos;t take:</span> {card.prohibited_items.join(", ")}
            </p>
          )}
          {card.notes.length > 0 && (
            <ul className="list-disc pl-5 text-stone-600">
              {card.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-stone-500">
            This replaces your load prices{card.items.length > 0 ? ", flat-rate items" : ""} and minimum. Your extra charges and costs stay as they are.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={buttonClass.primary}
              onClick={() => {
                saveSettings(next);
                setCard(null);
              }}
            >
              Use these rates
            </button>
            <button type="button" className={buttonClass.secondary} onClick={() => setCard(null)}>
              Discard
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
