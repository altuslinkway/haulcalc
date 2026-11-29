"use client";

import { deviceId } from "./feedback";

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      // The device id lets the server give each phone its own daily allowance of AI requests.
      headers: { "Content-Type": "application/json", "X-HaulCalc-Device": deviceId() },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status}).`);
  return json as T;
}
