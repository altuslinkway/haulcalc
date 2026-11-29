"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { buttonClass } from "@/components/styles";

export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-xl px-5 py-16">
      <h1 className="font-display text-[34px] leading-none font-extrabold">Something went wrong</h1>
      <p className="mt-3 text-[17px] text-stone-700">
        Your rates and jobs are safe on this phone. Try again, and if it keeps happening, reload the page.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className={buttonClass.primary} onClick={() => retry()}>
          Try again
        </button>
        {/* A full reload, not a client navigation: the error may be in the app's own state. */}
        <a href="/quote" className={buttonClass.secondary}>
          Reload the calculator
        </a>
      </div>
    </main>
  );
}
