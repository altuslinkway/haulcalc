import { AnalysisError, readRateCard } from "@/lib/ai/claude";
import { DEMO_RATE_CARD, demoDelay, isDemoMode } from "@/lib/ai/demo";
import { RateCardRequestSchema } from "@/lib/ai/schemas";
import { checkUsage, clientIp, deviceIdFrom } from "@/lib/usage/limits";
import { getUsageStore } from "@/lib/usage/server";

export const maxDuration = 120;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = RateCardRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Add 1–4 photos of your rate card." }, { status: 400 });
  }

  if (isDemoMode()) {
    await demoDelay();
    return Response.json({ rateCard: DEMO_RATE_CARD, demo: true });
  }

  // Same daily allowance idea as photo quotes, with a smaller number: an
  // owner reads their rate card once or twice, not all day.
  const usage = await checkUsage(getUsageStore(), {
    kind: "rate_card",
    deviceId: deviceIdFrom(request.headers),
    ip: clientIp(request.headers),
  });
  if (!usage.ok) return Response.json({ error: usage.message }, { status: 429 });

  try {
    const rateCard = await readRateCard(parsed.data.photos);
    return Response.json({ rateCard });
  } catch (err) {
    if (err instanceof AnalysisError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    console.error(err);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
