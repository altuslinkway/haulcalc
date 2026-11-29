"use client";

import { useSyncExternalStore } from "react";

// New owners start on starter prices. Until they've set their own (or said the
// starter ones are fine), the Quote screen reminds them, so nobody texts a
// customer a price built on numbers that aren't theirs.

const KEY = "haulcalc.pricesConfirmed";
/** Written the first time the owner changes anything in My rates. */
const SETTINGS_KEY = "haulcalc.settings.v3";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1" || window.localStorage.getItem(SETTINGS_KEY) !== null;
  } catch {
    // Storage blocked: don't nag on every visit.
    return true;
  }
}

/**
 * True once the owner has changed their rates or said the starter prices are
 * fine. Also true while the page is prerendered, so the reminder never flashes.
 */
export function usePricesConfirmed(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}

export function confirmPrices() {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    // Private mode or storage full: the reminder simply shows again next time.
  }
  listeners.forEach((l) => l());
}
