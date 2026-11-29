import { connection } from "next/server";
import { isDemoMode } from "@/lib/ai/demo";
import { getDb } from "@/lib/db";
import { getFeedbackStore } from "@/lib/learning/server";
import { CONTACT_EMAIL } from "@/lib/site";

/**
 * Is the site set up? For the owner's /status page. Says only yes or no for
 * each piece, never a key or an address.
 */
export async function GET() {
  // Always checked live, never prerendered.
  await connection();

  let database: "ok" | "not_configured" | "error" = "not_configured";
  if (getDb()) {
    try {
      // Reading through the store proves the login works and the tables could be created.
      await getFeedbackStore()?.recent(1, 1);
      database = "ok";
    } catch (err) {
      console.error("Health check: database failed", err);
      database = "error";
    }
  }

  return Response.json({
    ai: Boolean(process.env.ANTHROPIC_API_KEY),
    demo: isDemoMode(),
    database,
    contactEmail: Boolean(CONTACT_EMAIL),
  });
}
