"use client";

import { useEffect, useState } from "react";

interface Health {
  ai: boolean;
  demo: boolean;
  database: "ok" | "not_configured" | "error";
  contactEmail: boolean;
}

type Check = { ok: boolean; title: string; detail: string };

function checksFor(h: Health): Check[] {
  return [
    h.demo
      ? { ok: false, title: "Demo mode is on", detail: "Photo quotes return sample answers. Remove HAULCALC_DEMO from the environment variables and redeploy." }
      : h.ai
        ? { ok: true, title: "AI key is set", detail: "Photo quotes and rate card imports can run. Price a real job to confirm the key works." }
        : { ok: false, title: "AI key is missing", detail: "Add ANTHROPIC_API_KEY to the environment variables and redeploy. Until then only quick quotes work." },
    h.database === "ok"
      ? { ok: true, title: "Database is connected", detail: "Shared learning is saved and the daily limits are counted across the whole site." }
      : h.database === "error"
        ? { ok: false, title: "Database isn't answering", detail: "DATABASE_URL is set but the connection failed. Check the password and that you used the pooler connection string, then redeploy." }
        : { ok: false, title: "No database yet", detail: "Add DATABASE_URL (for Supabase: the Transaction pooler connection string) and redeploy. Without it, learning is off and the daily limits are only approximate." },
    h.contactEmail
      ? { ok: true, title: "Contact address is set", detail: "It shows on the privacy and terms pages and as Send feedback in the app." }
      : { ok: false, title: "No contact address", detail: "Add NEXT_PUBLIC_CONTACT_EMAIL and redeploy so people can reach you." },
  ];
}

export function StatusChecks() {
  const [health, setHealth] = useState<Health | "failed" | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setHealth)
      .catch(() => setHealth("failed"));
  }, []);

  if (health === null) return <p className="text-stone-500">Checking…</p>;
  if (health === "failed") return <p className="text-red-800">Couldn&apos;t reach the server to check. Reload to try again.</p>;

  return (
    <ul className="border-t-2 border-stone-900">
      {checksFor(health).map((c) => (
        <li key={c.title} className="flex gap-3 border-b border-stone-200 py-4">
          <span
            aria-hidden
            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${c.ok ? "bg-good" : "bg-warn"}`}
          >
            {c.ok ? "✓" : "!"}
          </span>
          <span>
            <span className="block font-display text-xl font-bold">
              <span className="sr-only">{c.ok ? "Done: " : "To do: "}</span>
              {c.title}
            </span>
            <span className="block text-stone-700">{c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
