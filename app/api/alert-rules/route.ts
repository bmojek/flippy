import { getAlertRules, setAlertRules } from "@/lib/monitor-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validRules(value: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] >= 150,
    ),
  );
}

function toArrayRules(value: Record<string, number> | null): Array<{ model: string; maxPrice: number }> {
  if (!value) return [];
  return Object.entries(value).map(([model, maxPrice]) => ({ model, maxPrice }));
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return false;
  if (!origin) return request.method === "GET";
  return new URL(origin).host === host;
}

export async function GET(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Dozwolone są tylko wywołania z tej strony." }, { status: 403 });
  }

  try {
    const rules = await getAlertRules();
    return Response.json({ rules: toArrayRules(rules) }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Nie udało się pobrać alertów.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Dozwolone są tylko wywołania z tej strony." }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({})) as { rules?: Record<string, unknown> };
    const rules = validRules(body.rules ?? {});
    await setAlertRules(rules);
    return Response.json({ rules: toArrayRules(rules) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Nie udało się zapisać alertów.";
    return Response.json({ error: message }, { status: 500 });
  }
}
