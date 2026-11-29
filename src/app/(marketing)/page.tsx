import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { SITE_WIDTH, SiteFooter, SiteHeader } from "@/components/site";
import { buttonClass, linkClass } from "@/components/styles";
import { DEMO_ESTIMATE } from "@/lib/ai/demo";
import { money, moneyRange } from "@/lib/format";
import { DEFAULT_DETAILS, DEFAULT_SETTINGS } from "@/lib/pricing/defaults";
import { computeQuote } from "@/lib/pricing/engine";
import { buildQuoteMessage } from "@/lib/pricing/message";
import jobsShot from "../../../public/shots/jobs.png";
import quickShot from "../../../public/shots/quick.png";
import quoteShot from "../../../public/shots/quote.png";

// The public website. Everything links into the app at /quote.

// The example job is priced by the real engine on the starter rates, so the
// numbers and the text on this page are exactly what the app produces.
const example = (() => {
  const details = { ...DEFAULT_DETAILS, customerName: "Dana", distanceMiles: 30 };
  const quote = computeQuote(DEFAULT_SETTINGS, DEMO_ESTIMATE, details);
  return { quote, message: buildQuoteMessage(DEFAULT_SETTINGS, DEMO_ESTIMATE, details, quote, "range") };
})();

const steps = [
  {
    title: "Add the photos",
    text: "Drop in the pictures your customer sent. No photos yet? There's a ready-made text asking for the right shots, with your own questions on it.",
  },
  {
    title: "Check the price",
    text: "You get a price range built from your load prices and flat-rate items. If the size looks off, tap 1/4, 1/2, 3/4 or Full and it reprices. Would you charge something else? Type it in and it learns.",
  },
  {
    title: "Text it back",
    text: "The quote is written for you: the price, what's included, how long it's good for and anything you won't take. Change what you like and send it from your own number.",
  },
];

const whatsInIt = [
  {
    title: "Your prices",
    text: "Four load prices, a minimum, and a flat price for anything you like: $50 for a TV, $170 for a fridge. Snap a photo of your rate card and they fill themselves in.",
  },
  {
    title: "It learns how you price",
    text: "Would you charge more than it says? Type your price and why. After a few quotes it starts where you'd price it, and your reasons are read with your next photos.",
  },
  {
    title: "A range that holds up",
    text: "Quotes leave room for what the photos don't show, so the price you text is a price you can stand behind at the door.",
  },
  {
    title: "What you'd keep",
    text: "Every quote shows what's left after dump fees, gas and helper pay, before you send it.",
  },
  {
    title: "Discounts and one-off charges",
    text: "One switch takes your curbside discount off. Add a percent off for a repeat customer, or a charge for same-day, a long carry or taking something apart.",
  },
  {
    title: "A quote that answers what's next",
    text: "Every quote says how long the price is good, how to pay you and when you can come. If you charge sales tax, set the rate once and every quote names it.",
  },
  {
    title: "More junk than they said",
    text: "At the door, tap what's been added and text the new total. You get a yes in writing before anything extra goes on the trailer.",
  },
  {
    title: "Follow-ups, reminders and thank-yous",
    text: "Jobs shows when a quote has gone quiet and writes the follow-up. There's a reminder for the day before, and a thank-you with the total and your review link.",
  },
];

const questions = [
  {
    q: "Does the AI set my prices?",
    a: "No. It only sizes up the job from the photos: what's there and how much room it takes. Your load prices and flat-rate items set the price, the same way every time.",
  },
  {
    q: "How accurate is it?",
    a: "It's an estimate from photos, so treat it as a second opinion. Quotes come as a range that leaves room for what the pictures don't show, and you can fix the size in one tap. When you'd charge something different, say so: it adjusts to you after three quotes. Always confirm the price on site before you start.",
  },
  {
    q: "What does it cost?",
    a: "It's free. Photo quotes have a daily limit to keep the running costs under control. Quick quotes have no limit.",
  },
  {
    q: "What about sales tax?",
    a: "Some states tax junk removal and most don't. If yours does, set your rate in My rates: every quote then says plus tax, and the tax is left out of what you keep. Whether you owe it is between you and your state.",
  },
  {
    q: "Do my customers need to download anything?",
    a: "No. They text you photos like they already do, and you text back a normal message.",
  },
  {
    q: "Where does my information go?",
    a: "Your rates, jobs and customer names stay on your phone. Photos are sent to our AI provider to be sized up, and we don't keep them. The privacy page has the details.",
  },
  {
    q: "I don't have a rate card. Can I still use it?",
    a: "Yes. It starts you on typical prices from independent haulers' published rates. Change any of them in My rates.",
  },
];

const H2 = "font-display text-[clamp(28px,4vw,40px)] leading-[1.05] font-extrabold tracking-[-0.01em]";

/** A real screenshot of the app, shown at phone size. */
function Shot({ src, alt, preload = false }: { src: StaticImageData; alt: string; preload?: boolean }) {
  return (
    <Image
      src={src}
      alt={alt}
      preload={preload}
      sizes="(min-width: 768px) 340px, 82vw"
      className="mx-auto h-auto w-full max-w-[340px] rounded-lg border border-stone-300 shadow-[0_18px_40px_rgba(20,23,28,0.14)]"
    />
  );
}

export default function HomePage() {
  const { quote, message } = example;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />

      <main className="flex-1">
        <section className={`${SITE_WIDTH} grid items-center gap-10 pt-10 pb-16 md:grid-cols-[1.15fr_0.85fr] md:pt-16`}>
          <div>
            <h1 className="font-display text-[clamp(40px,6.4vw,68px)] leading-[0.98] font-extrabold tracking-[-0.02em] text-balance">
              Price junk jobs from the photos customers text you
            </h1>
            <p className="mt-5 max-w-[34em] text-lg leading-relaxed text-stone-700">
              Add the photos and HaulCalc sizes up the load, prices it from your own rates and writes the text back. You check it
              and hit send.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/quote" className={`${buttonClass.primary} min-h-14 px-7 text-xl`}>
                Price a job
              </Link>
              <a href="#how" className={linkClass}>
                See how it works
              </a>
            </div>
            <p className="mt-4 text-[15px] text-stone-600">Free. Runs in your phone&apos;s browser. No account, nothing to install.</p>
          </div>
          <Shot
            src={quoteShot}
            alt="The HaulCalc quote screen: a price range of $705 to $810 for a garage cleanout, with buttons to change the load size, a box for your own price, and a button to text the quote."
            preload
          />
        </section>

        <section id="how" className={`${SITE_WIDTH} scroll-mt-4`}>
          <div className="border-t-2 border-stone-900 pt-6 pb-14">
            <h2 className={H2}>How it works</h2>
            <ol className="mt-6 grid gap-x-10 gap-y-8 md:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title}>
                  <span className="font-display text-[44px] leading-none font-extrabold text-accent" aria-hidden>
                    {i + 1}
                  </span>
                  <h3 className="mt-2 font-display text-2xl font-bold">{s.title}</h3>
                  <p className="mt-1.5 text-[17px] leading-relaxed text-stone-700">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={SITE_WIDTH}>
          <div className="grid items-center gap-8 border-t-2 border-stone-900 py-12 md:grid-cols-2 md:gap-14">
            <div>
              <h2 className={H2}>On the phone with a customer? Quick quote</h2>
              <p className="mt-3 max-w-[32em] text-[17px] leading-relaxed text-stone-700">
                Skip the photos. Tap the load size, add items like a TV or a fridge, and the price is ready while they&apos;re still
                on the line.
              </p>
            </div>
            <Shot
              src={quickShot}
              alt="Quick quote: load sizes from 1/8 to Full with their prices, counters for flat-rate items, and a price of $480 ready to text."
            />
          </div>
          <div className="grid items-center gap-8 border-t-2 border-stone-900 py-12 md:grid-cols-2 md:gap-14">
            <div className="md:order-2">
              <h2 className={H2}>Follow each quote to paid</h2>
              <p className="mt-3 max-w-[32em] text-[17px] leading-relaxed text-stone-700">
                Every quote you send lands in Jobs with the text you sent. Nudge the quiet ones, set the day and arrival window
                when they book, and mark it done when you&apos;re paid. HaulCalc adds up the month and what you kept after dump
                fees, gas and helper pay.
              </p>
            </div>
            <Shot
              src={jobsShot}
              alt="The Jobs screen: money made this month, what you kept, dump fees and booked work, above a booked job with its day, arrival window and a reminder text."
            />
          </div>
        </section>

        <section id="whats-in-it" className={`${SITE_WIDTH} scroll-mt-4`}>
          <div className="border-t-2 border-stone-900 pt-6 pb-14">
            <h2 className={H2}>What&apos;s in it</h2>
            <dl className="mt-4 grid gap-x-14 md:grid-cols-2">
              {whatsInIt.map((f) => (
                <div key={f.title} className="border-b border-stone-200 py-4">
                  <dt className="font-display text-xl font-bold">{f.title}</dt>
                  <dd className="mt-1 text-[17px] leading-relaxed text-stone-700">{f.text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 max-w-[40em] text-[17px] leading-relaxed text-stone-700">
              <strong className="text-stone-900">It&apos;s a calculator, not office software.</strong> No scheduling, invoices or
              card payments. HaulCalc does one job: it gets a price you trust out the door fast.
            </p>
          </div>
        </section>

        <section className={SITE_WIDTH}>
          <div className="border-t-2 border-stone-900 pt-6 pb-14">
            <h2 className={H2}>One job, start to finish</h2>
            <p className="mt-2 max-w-[40em] text-[17px] leading-relaxed text-stone-700">
              A garage cleanout on the starter prices, 30 miles out. This is the breakdown you see and the text it writes.
            </p>
            <div className="mt-6 grid gap-10 md:grid-cols-2 md:gap-14">
              <div>
                <ul>
                  {quote.lines.map((l) => (
                    <li key={l.label} className="flex justify-between gap-4 border-b border-stone-200 py-2.5 text-[17px]">
                      <span>
                        {l.label}
                        <span className="block text-sm text-stone-500">{l.detail}</span>
                      </span>
                      <span className="whitespace-nowrap tabular-nums">{moneyRange(l.amount.low, l.amount.high)}</span>
                    </li>
                  ))}
                  <li className="-mt-px flex justify-between gap-4 border-t-2 border-stone-900 py-2.5 font-display text-2xl font-bold">
                    <span>Total</span>
                    <span className="tabular-nums">{moneyRange(quote.total.low, quote.total.high)}</span>
                  </li>
                  <li className="flex justify-between gap-4 border-t border-stone-200 py-2.5 text-[17px] text-good">
                    <span className="font-semibold">You keep about</span>
                    <span className="font-display text-xl font-bold whitespace-nowrap tabular-nums">
                      {moneyRange(quote.keep.low, quote.keep.high)}
                    </span>
                  </li>
                </ul>
                <p className="mt-3 text-[15px] text-stone-600">
                  Or quote one price: {money(quote.suggested)}. Dump fees, gas and a helper are already taken out of what you keep.
                </p>
              </div>
              <p className="max-w-[30rem] self-start rounded-[18px_18px_4px_18px] bg-accent px-5 py-4 text-[17px] leading-snug whitespace-pre-wrap text-white md:justify-self-end">
                {message}
              </p>
            </div>
          </div>
        </section>

        <section id="questions" className={`${SITE_WIDTH} scroll-mt-4`}>
          <div className="border-t-2 border-stone-900 pt-6 pb-14">
            <h2 className={H2}>Questions</h2>
            <div className="mt-4 max-w-[46rem]">
              {questions.map((f) => (
                <details key={f.q} className="group border-b border-stone-200">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-2 font-display text-xl font-bold">
                    {f.q}
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 transition group-open:rotate-180" aria-hidden="true">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </summary>
                  <p className="pb-4 text-[17px] leading-relaxed text-stone-700">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-accent text-white">
          <div className={`${SITE_WIDTH} flex flex-wrap items-center justify-between gap-6 py-12`}>
            <h2 className={H2}>Price your next job in about a minute</h2>
            <Link href="/quote" className={`${buttonClass.inverse} min-h-14 px-7 text-xl`}>
              Open the calculator
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
