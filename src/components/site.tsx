import Link from "next/link";
import type { ReactNode } from "react";
import { CONTACT_EMAIL } from "@/lib/site";
import { Logo } from "./Logo";
import { buttonClass } from "./styles";

// The public website's frame: the same header and footer on the home page and
// the privacy and terms pages.

export const SITE_WIDTH = "mx-auto w-full max-w-[1080px] px-5";

export function SiteHeader() {
  return (
    <header className="border-b border-stone-200">
      <div className={`${SITE_WIDTH} flex items-center justify-between gap-4 py-3`}>
        <Link href="/" aria-label="HaulCalc home" className="flex min-h-11 items-center">
          <Logo />
        </Link>
        <nav aria-label="Site" className="hidden items-center gap-7 text-[15px] font-semibold text-stone-700 md:flex">
          <Link href="/#how" className="hover:text-stone-900">
            How it works
          </Link>
          <Link href="/#whats-in-it" className="hover:text-stone-900">
            What&apos;s in it
          </Link>
          <Link href="/#questions" className="hover:text-stone-900">
            Questions
          </Link>
        </nav>
        <Link href="/quote" className={`${buttonClass.primary} min-h-11 py-2`}>
          Open the calculator
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t-2 border-stone-900">
      <div className={`${SITE_WIDTH} flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-8 text-[15px]`}>
        <Logo size="sm" />
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-stone-700">
          <Link href="/quote" className="underline-offset-4 hover:underline">
            Calculator
          </Link>
          <Link href="/privacy" className="underline-offset-4 hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="underline-offset-4 hover:underline">
            Terms
          </Link>
          {CONTACT_EMAIL && (
            <a href={`mailto:${CONTACT_EMAIL}`} className="underline-offset-4 hover:underline">
              Contact
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}

/** A plain reading page (privacy, terms): a title, when it was last changed, then short sections. */
export function ReadingPage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className={`${SITE_WIDTH} flex-1 py-12`}>
        <div className="max-w-[44rem]">
          <h1 className="font-display text-[clamp(34px,5vw,48px)] leading-none font-extrabold tracking-[-0.01em]">{title}</h1>
          {updated && <p className="mt-2 text-[15px] text-stone-500">Last updated {updated}</p>}
          <div className="mt-8 space-y-8 text-[17px] leading-relaxed text-stone-800">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export function ReadingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t-2 border-stone-900 pt-3">
      <h2 className="font-display text-2xl font-bold">{title}</h2>
      <div className="mt-2 space-y-3 [&_a]:font-semibold [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** How to reach the owner, or a plain note when no address is set up yet. */
export function ContactLine({ lead }: { lead: string }) {
  return CONTACT_EMAIL ? (
    <p>
      {lead} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
    </p>
  ) : null;
}
