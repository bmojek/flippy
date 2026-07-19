import { getLatestOffers } from "@/lib/olx";
import {
  acquireLock, forget, getAlertRules, getSignature, initialize, isInitialized,
  markNotified, markSeen, releaseLock, setAlertRules, setSignature,
} from "@/lib/monitor-store";
import { sendPush } from "@/lib/pushover";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function validRules(value: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(Object.entries(value).filter(
    (entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] >= 150,
  ));
}

async function loadRules(override?: Record<string, unknown>) {
  if (override) {
    const parsed = validRules(override);
    await setAlertRules(parsed);
    return parsed;
  }
  const stored = await getAlertRules();
  if (stored) return stored;
  const raw = process.env.IPHONE_ALERTS_JSON;
  if (!raw) throw new Error("Brak IPHONE_ALERTS_JSON.");
  return validRules(JSON.parse(raw) as Record<string, unknown>);
}

async function runMonitor(overrideRules?: Record<string, unknown>) {
  let locked = false;
  try {
    locked = await acquireLock();
    if (!locked) return Response.json({ ok: true, skipped: "Monitor już pracuje." }, { status: 202 });

    const alertRules = await loadRules(overrideRules);
    const offers = await getLatestOffers();
    const signature = offers.map((offer) => `${offer.id}:${offer.priceValue}`).join("|");

    if (!(await isInitialized())) {
      await initialize();
      await setSignature(signature);
      return Response.json({ ok: true, initialized: true, checked: offers.length, sent: 0 });
    }
    if ((await getSignature()) === signature) {
      return Response.json({ ok: true, unchanged: true, checked: offers.length, sent: 0 });
    }

    const sent: Array<{ id: string; model: string; price: number }> = [];
    for (const offer of offers) {
      const maxPrice = alertRules[offer.model];
      if (!maxPrice || offer.priceValue === null || offer.priceValue > maxPrice) continue;
      if (!(await markSeen(offer))) continue;
      try {
        await sendPush(`${offer.model} — ${offer.price}`, `${offer.title}\n${offer.location}`, offer.url);
      } catch (error) {
        await forget(offer.id);
        throw error;
      }
      await markNotified(offer.id);
      sent.push({ id: offer.id, model: offer.model, price: offer.priceValue });
    }
    await setSignature(signature);
    return Response.json({ ok: true, checked: offers.length, sent: sent.length, offers: sent });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Nieznany błąd monitora.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  } finally {
    if (locked) try { await releaseLock(); } catch { /* Lock expires automatically. */ }
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) {
    return Response.json({ error: "Dozwolone są tylko wywołania z tej strony." }, { status: 403 });
  }
  const body = await request.json().catch(() => ({})) as { rules?: Record<string, unknown> };
  return runMonitor(body.rules);
}
