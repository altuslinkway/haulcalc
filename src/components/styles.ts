// Class names shared by the app's controls and the website's pages. Kept out
// of ui.tsx so server-rendered pages can use them too.

export const inputClass =
  "w-full min-w-0 rounded-md border border-stone-400 bg-white px-3 py-2.5 text-base text-stone-900 placeholder:text-stone-500 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25";

const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-4 py-3 font-display text-[17px] leading-tight font-bold disabled:opacity-45";

export const buttonClass = {
  primary: `${buttonBase} bg-accent text-white hover:bg-accent-deep active:bg-accent-deep`,
  secondary: `${buttonBase} border-[1.5px] border-stone-900 bg-white text-stone-900 active:bg-stone-100`,
  /** For use on the blue blocks. */
  inverse: `${buttonBase} bg-white text-accent active:bg-accent-soft`,
  ghost:
    "inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap text-sm font-bold text-accent underline-offset-4 hover:underline",
};

/** An inline text link or link-like button. */
export const linkClass = "font-bold text-accent underline-offset-4 hover:underline";
