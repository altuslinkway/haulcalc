"use client";

import { useId, useState, type ReactNode } from "react";
import { inputClass } from "./styles";

export { buttonClass, inputClass, linkClass } from "./styles";

/**
 * One part of a screen, laid out like a printed form: an ink rule, a heading,
 * then the fields. Screens are stacks of these on plain white, not cards.
 */
export function Section({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`border-t-2 border-stone-900 pt-3 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-xl leading-tight font-bold text-stone-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.01em]">{title}</h1>
      {action}
    </div>
  );
}

const TAG_TONES = {
  neutral: "border-stone-400 text-stone-600",
  muted: "border-stone-300 text-stone-400",
  accent: "border-accent text-accent",
  good: "border-good text-good",
  warn: "border-warn text-warn",
  onAccent: "border-white/70 text-white",
};

/** A small stamped label: job status, confidence, demo data. */
export function Tag({ tone = "neutral", children }: { tone?: keyof typeof TAG_TONES; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-[3px] border-[1.5px] px-1.5 text-[11px] leading-[18px] font-bold tracking-[0.06em] whitespace-nowrap uppercase ${TAG_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  hideLabel = false,
  children,
}: {
  label: string;
  hint?: string;
  /** Still read out by screen readers, for rows under a shared heading. */
  hideLabel?: boolean;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block text-[13px] font-semibold text-stone-700"}>
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

export function TextField({
  label,
  hint,
  hideLabel,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: "text" | "tel" | "email" | "url";
}) {
  return (
    <Field label={label} hint={hint} hideLabel={hideLabel}>
      {(id) => (
        <input
          id={id}
          className={inputClass}
          value={value}
          placeholder={placeholder}
          inputMode={inputMode}
          type={inputMode === "tel" ? "tel" : "text"}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  value,
  onChange,
  placeholder,
  rows = 3,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <textarea
          id={id}
          rows={rows}
          className={inputClass}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/**
 * A number input that lets people clear it and retype without it snapping
 * back to 0, while still following outside changes to `value`.
 */
export function NumberField({
  label,
  hint,
  hideLabel,
  value,
  onChange,
  prefix,
  suffix,
  parse = parseNumber,
  format = String,
  inputMode = "decimal",
  big = false,
}: {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  value: number;
  onChange: (v: number) => void;
  prefix?: string;
  suffix?: string;
  parse?: (text: string) => number | null;
  format?: (v: number) => string;
  inputMode?: "decimal" | "numeric" | "text";
  /** For the prices that matter most: large numerals. */
  big?: boolean;
}) {
  const [text, setText] = useState(format(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(format(value));
  }

  return (
    <Field label={label} hint={hint} hideLabel={hideLabel}>
      {(id) => (
        <div className="flex items-center rounded-md border border-stone-400 bg-white focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
          {prefix && <span className={`pl-3 text-stone-500 ${big ? "font-display text-xl font-bold" : ""}`}>{prefix}</span>}
          <input
            id={id}
            inputMode={inputMode}
            className={`w-full min-w-0 rounded-md bg-transparent px-2 text-stone-900 focus:outline-none ${
              big ? "py-1.5 font-display text-[30px] leading-tight font-extrabold tabular-nums" : "py-2.5 text-base"
            }`}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const n = parse(e.target.value);
              if (n !== null) {
                setShown(n);
                onChange(n);
              }
            }}
            onBlur={() => setText(format(value))}
          />
          {suffix && <span className="pr-3 text-sm whitespace-nowrap text-stone-500">{suffix}</span>}
        </div>
      )}
    </Field>
  );
}

function parseNumber(text: string): number | null {
  const n = Number(text.replace(/[$,\s]/g, ""));
  return text.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

/** For optional amounts shown blank when zero: clearing the box sets it back to zero. */
export function parseOptionalNumber(text: string): number | null {
  return text.trim() === "" ? 0 : parseNumber(text);
}
export const blankWhenZero = (n: number) => (n > 0 ? String(n) : "");

export function Stepper({
  value,
  onChange,
  min = 0,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  label: string;
}) {
  const btn =
    "flex h-10 w-10 items-center justify-center rounded-md border border-stone-400 bg-white text-xl font-semibold text-stone-800 active:bg-stone-100 disabled:opacity-35";
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={btn} aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <span className="w-8 text-center text-[17px] font-bold tabular-nums">{value}</span>
      <button type="button" className={btn} aria-label={`More ${label}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

/** A hard-edged either/or switch: one outlined box, the chosen side inked in. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col overflow-hidden rounded-md border-[1.5px] border-stone-900"
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 px-3 font-display text-base font-bold ${i > 0 ? "border-l-[1.5px] border-stone-900" : ""} ${
            o.value === value ? "bg-stone-900 text-white" : "bg-white text-stone-700 active:bg-stone-100"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export { money, moneyRange } from "@/lib/format";

/** A labeled on/off switch row. */
export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-stone-900">{label}</span>
        {hint && <span className="block text-[13px] text-stone-500">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-stone-300 transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40 after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
      />
    </label>
  );
}

export function Select<T extends string>({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
