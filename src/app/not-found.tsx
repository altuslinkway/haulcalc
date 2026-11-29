import Link from "next/link";
import { SITE_WIDTH, SiteFooter, SiteHeader } from "@/components/site";
import { buttonClass } from "@/components/styles";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className={`${SITE_WIDTH} flex-1 py-16`}>
        <h1 className="font-display text-[clamp(34px,5vw,48px)] leading-none font-extrabold">That page isn&apos;t here</h1>
        <p className="mt-3 max-w-[32em] text-[17px] text-stone-700">The link may be old or mistyped. The calculator is where it always was.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/quote" className={buttonClass.primary}>
            Open the calculator
          </Link>
          <Link href="/" className={buttonClass.secondary}>
            Home
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
