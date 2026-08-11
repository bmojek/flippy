import "server-only";
import { detectIphoneModel } from "./iphone-model";

export const OLX_URL =
  "https://www.olx.pl/elektronika/telefony/smartfony-telefony-komorkowe/iphone/?courier=1&search%5Border%5D=created_at%3Adesc";
const OLX_API_URL =
  "https://www.olx.pl/api/v1/offers?offset=0&limit=20&category_id=2298&sort_by=created_at%3Adesc&suggest_filters=false&return_filters=false&courier=1";
export type Offer = {
  id: string;
  title: string;
  url: string;
  price: string;
  priceValue: number | null;
  model: string;
  location: string;
  image: string | null;
  publishedAt: string | null;
};

const headers = {
  accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "pl-PL,pl;q=0.9,en;q=0.7",
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
};
const FALLBACK_PROXY_URL =
  process.env.OLX_PROXY_URL?.trim() || "https://r.jina.ai/http://";

function buildProxyUrl(url: string): string {
  return `${FALLBACK_PROXY_URL}${url.replace(/^https?:\/\//, "")}`;
}

function parseJsonPayload(payload: string): { data?: unknown[] } | null {
  if (!payload?.trim()) return null;
  const text = payload.trim();

  try {
    return JSON.parse(text) as { data?: unknown[] };
  } catch {
    // ignore
  }

  const openBrace = text.indexOf("{");
  const closeBrace = text.lastIndexOf("}");
  const openBracket = text.indexOf("[");
  const closeBracket = text.lastIndexOf("]");

  const start = Math.min(
    openBrace >= 0 ? openBrace : Number.POSITIVE_INFINITY,
    openBracket >= 0 ? openBracket : Number.POSITIVE_INFINITY,
  );
  const end = Math.max(
    closeBrace >= 0 ? closeBrace : Number.NEGATIVE_INFINITY,
    closeBracket >= 0 ? closeBracket : Number.NEGATIVE_INFINITY,
  );

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }

  try {
    return JSON.parse(text.slice(start, end + 1)) as { data?: unknown[] };
  } catch {
    return null;
  }
}

async function readJsonPayload(response: Response): Promise<{ data?: unknown[] }> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await response.json()) as { data?: unknown[] };
  }

  const payloadText = await response.text();
  const payload = parseJsonPayload(payloadText);
  if (payload) return payload;

  throw new Error("OLX zmienił format odpowiedzi i nie udało się odczytać ofert.");
}

async function fetchOlxPayload(): Promise<{ data?: unknown[] }> {
  try {
    const directResponse = await fetch(OLX_API_URL, {
      headers: {
        ...headers,
        accept: "application/json",
        "cache-control": "no-cache, no-store, max-age=0",
        pragma: "no-cache",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (directResponse.ok) {
      return readJsonPayload(directResponse);
    }

    if (directResponse.status !== 403 && directResponse.status !== 429) {
      throw new Error(`OLX odpowiedział kodem ${directResponse.status}.`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("OLX odpowiedział kodem")) {
      throw error;
    }
  }

  const proxyResponse = await fetch(buildProxyUrl(OLX_API_URL), {
    headers: {
      accept: "text/plain,application/json,*/*;q=0.8",
      "accept-language": headers["accept-language"],
      "user-agent": headers["user-agent"],
      "cache-control": "no-cache, no-store, max-age=0",
      pragma: "no-cache",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  if (!proxyResponse.ok) {
    throw new Error(`OLX odpowiedział kodem ${proxyResponse.status}.`);
  }

  return readJsonPayload(proxyResponse);
}

function text(v: unknown): string {
  if (typeof v === "string" || typeof v === "number") return String(v).trim();
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return text(o.label ?? o.name ?? o.value ?? o.displayValue);
  }
  return "";
}
function url(v: unknown): string {
  try {
    return new URL(text(v), "https://www.olx.pl").href;
  } catch {
    return "";
  }
}
function image(v: unknown): string | null {
  if (Array.isArray(v)) return image(v[0]);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return image(o.link ?? o.url ?? o.src ?? o.photo);
  }
  const result = url(v);
  return result.startsWith("http")
    ? result.replace(/%7Bwidth%7D/gi, "800").replace(/%7Bheight%7D/gi, "600")
    : null;
}
function price(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") return `${v.toLocaleString("pl-PL")} zł`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>,
      amount = text(o.regularPrice ?? o.value ?? o.amount ?? o.label),
      currency = text(o.currency) || "zł";
    if (amount) return `${amount} ${currency === "PLN" ? "zł" : currency}`;
  }
  return "Cena niepodana";
}
function parameter(o: Record<string, unknown>, key: string): unknown {
  if (!Array.isArray(o.params)) return undefined;
  const result = o.params.find((item) => {
    if (!item || typeof item !== "object") return false;
    return text((item as Record<string, unknown>).key) === key;
  }) as Record<string, unknown> | undefined;
  return result?.value;
}
function numericPrice(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return numericPrice(o.regularPrice ?? o.value ?? o.amount ?? o.label);
  }
  const parsed = Number(text(v).replace(/\s/g, "").replace(",", ".").replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
function asOffer(v: unknown): Offer | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>,
    href = url(o.url ?? o.href ?? o.link),
    title = text(o.title ?? o.name);
  if (!title || !href.includes("olx.pl") || !/\/d\/oferta\//i.test(href))
    return null;
  const loc = (o.location ?? o.city ?? o.areaServed) as
    | Record<string, unknown>
    | undefined;
  const offerPrice = o.price ?? o.priceValue ?? parameter(o, "price");
  return {
    id:
      text(o.id ?? o.offerId) || href.match(/-ID([^/.]+)\.html/i)?.[1] || href,
    title,
    model: detectIphoneModel(title),
    url: href,
    price: price(offerPrice),
    priceValue: numericPrice(offerPrice),
    location:
      text(loc?.city ?? loc?.name ?? o.location ?? o.areaServed) ||
      "Lokalizacja niepodana",
    image: image(o.photos ?? o.images ?? o.image),
    publishedAt:
      text(
        o.createdTime ??
          o.created_time ??
          o.created_at ??
          o.dateCreated ??
          o.datePublished,
      ) ||
      null,
  };
}
function collect(v: unknown, out: Offer[], seen = new Set<unknown>()) {
  if (!v || typeof v !== "object" || seen.has(v)) return;
  seen.add(v);
  const offer = asOffer(v);
  if (offer) out.push(offer);
  for (const child of Array.isArray(v)
    ? v
    : Object.values(v as Record<string, unknown>))
    collect(child, out, seen);
}
export async function getLatestOffers(): Promise<Offer[]> {
  const payload = await fetchOlxPayload();
  const offers: Offer[] = [];
  collect(payload.data ?? [], offers);
  const unique = [
    ...new Map(offers.map((offer) => [offer.url, offer])).values(),
  ];
  if (!unique.length)
    throw new Error(
      "OLX zmienił format strony i nie udało się odczytać ofert.",
    );
  return unique
    .filter((offer) => offer.priceValue !== null && offer.priceValue >= 150)
    .sort((a, b) => {
      const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
      const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
      return bTime - aTime;
    })
    .slice(0, 20);
}
