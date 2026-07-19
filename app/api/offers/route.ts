import { getLatestOffers, OLX_URL } from "@/lib/olx";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const offers = await getLatestOffers();
    return Response.json(
      { offers, source: OLX_URL, fetchedAt: new Date().toISOString() },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Nieznany błąd pobierania.";
    return Response.json(
      { offers: [], source: OLX_URL, error: message },
      { status: 502 },
    );
  }
}
