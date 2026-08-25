"use client";
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Offer } from "@/lib/olx";
import type { Deal } from "@/lib/monitor-store";
import { IPHONE_MODELS } from "@/lib/iphone-model";

type ApiResult = { offers: Offer[]; fetchedAt?: string; error?: string };
type AlertRule = { model: string; maxPrice: number };
const SEEN_KEY = "flippy-seen-offers";

function dateLabel(value: string | null) {
  if (!value) return "Najnowsze ogłoszenie";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("pl-PL", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(date);
}

export default function OffersDashboard() {
  const [data, setData] = useState<ApiResult>({ offers: [] });
  const [loading, setLoading] = useState(true);
  const [model, setModel] = useState("Wszystkie modele");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const rulesRef = useRef<AlertRule[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const readyRef = useRef(false);

  const checkAlerts = useCallback((offers: Offer[]) => {
    const fresh = offers.filter((offer) => !seenRef.current.has(offer.id));
    if (readyRef.current) {
      for (const offer of fresh) {
        const rule = rulesRef.current.find(
          (item) =>
            item.model === offer.model &&
            offer.priceValue !== null &&
            offer.priceValue <= item.maxPrice,
        );
        if (!rule) continue;
        setFlash(`${offer.model} za ${offer.price} — ${offer.title}`);
        if ("Notification" in window && Notification.permission === "granted")
          new Notification(`Flippy: ${offer.model} za ${offer.price}`, {
            body: offer.title,
          });
      }
    }
    offers.forEach((offer) => seenRef.current.add(offer.id));
    localStorage.setItem(
      SEEN_KEY,
      JSON.stringify([...seenRef.current].slice(-500)),
    );
    readyRef.current = true;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/offers", { cache: "no-store" });
      const result = (await response.json()) as ApiResult;
      setData(result);
      if (response.ok) checkAlerts(result.offers);
    } catch {
      setData({
        offers: [],
        error: "Nie udało się połączyć z serwerem aplikacji.",
      });
    } finally {
      setLoading(false);
    }
  }, [checkAlerts]);

  const loadDeals = useCallback(async () => {
    try {
      const response = await fetch("/api/deals", { cache: "no-store" });
      const result = await response.json() as { deals: Deal[] };
      if (response.ok) setDeals(result.deals.slice(0, 5));
    } catch { /* The next interval retries. */ }
  }, []);

  const persistRules = useCallback(async (nextRules: AlertRule[]) => {
    rulesRef.current = nextRules;
    setRules(nextRules);
    try {
      const response = await fetch("/api/alert-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: Object.fromEntries(nextRules.map((rule) => [rule.model, rule.maxPrice])) }),
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Nie udało się zapisać cen.");
      setFlash("Ceny alertów zostały zapisane dla wszystkich użytkowników.");
    } catch {
      setFlash("Nie udało się zapisać cen alertów.");
    }
  }, []);

  const loadRules = useCallback(async () => {
    try {
      const response = await fetch("/api/alert-rules", { cache: "no-store" });
      const result = await response.json() as { rules?: AlertRule[] };
      if (!response.ok) throw new Error("Failed");
      const nextRules = result.rules ?? [];
      rulesRef.current = nextRules;
      setRules(nextRules);
      setDraftPrices(Object.fromEntries(nextRules.map((rule) => [rule.model, String(rule.maxPrice)])));
      return nextRules;
    } catch {
      const fallback = [] as AlertRule[];
      rulesRef.current = fallback;
      setRules(fallback);
      setDraftPrices({});
      return fallback;
    }
  }, []);

  const triggerMonitor = useCallback(async () => {
    try {
      await fetch("/api/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        cache: "no-store",
      });
      await loadDeals();
    } catch {
      // The next 30-second interval retries a temporary monitoring failure.
    }
  }, [loadDeals]);

  useEffect(() => {
    try {
      seenRef.current = new Set(
        JSON.parse(localStorage.getItem(SEEN_KEY) || "[]") as string[],
      );
    } catch {
      localStorage.removeItem(SEEN_KEY);
    }
    const initial = window.setTimeout(() => void load(), 0);
    const initialRules = window.setTimeout(() => void loadRules(), 0);
    const initialDeals = window.setTimeout(() => void loadDeals(), 200);
    const initialMonitor = window.setTimeout(() => void triggerMonitor(), 1_000);
    const timer = window.setInterval(load, 60_000);
    const monitorTimer = window.setInterval(triggerMonitor, 30_000);
    const dealsTimer = window.setInterval(loadDeals, 30_000);
    return () => {
      window.clearTimeout(initial);
      window.clearTimeout(initialRules);
      window.clearTimeout(initialDeals);
      window.clearTimeout(initialMonitor);
      window.clearInterval(timer);
      window.clearInterval(monitorTimer);
      window.clearInterval(dealsTimer);
    };
  }, [load, loadDeals, loadRules, persistRules, triggerMonitor]);

  const visible = useMemo(
    () =>
      data.offers.filter((offer) => {
        if (model !== "Wszystkie modele" && offer.model !== model) return false;
        if (
          minPrice &&
          (offer.priceValue === null || offer.priceValue < Number(minPrice))
        )
          return false;
        if (
          maxPrice &&
          (offer.priceValue === null || offer.priceValue > Number(maxPrice))
        )
          return false;
        return true;
      }),
    [data.offers, model, minPrice, maxPrice],
  );

  function saveRule(targetModel: string) {
    const value = Number(draftPrices[targetModel]);
    if (!value || value < 1) return;
    const next = [
      ...rules.filter((rule) => rule.model !== targetModel),
      { model: targetModel, maxPrice: value },
    ];
    void persistRules(next);
    void triggerMonitor();
  }
  function removeRule(target: string) {
    const next = rules.filter((rule) => rule.model !== target);
    void persistRules(next);
    setDraftPrices((current) => ({ ...current, [target]: "" }));
    void triggerMonitor();
  }
  async function enableNotifications() {
    if (!("Notification" in window)) {
      setFlash("Ta przeglądarka nie obsługuje powiadomień systemowych.");
      return;
    }
    const permission = await Notification.requestPermission();
    setFlash(
      permission === "granted"
        ? "Powiadomienia zostały włączone."
        : "Przeglądarka nie zezwoliła na powiadomienia.",
    );
  }

  return (
    <main>
      <header className="hero">
        <div className="eyebrow">
          <span /> LIVE MARKET WATCH
        </div>
        <h1>
          Świeże iPhone’y
          <br />
          <em>z OLX.</em>
        </h1>
        <p>
          Filtruj oferty i ustaw cenę, przy której Flippy powiadomi Cię o nowym
          ogłoszeniu.
        </p>
        <div className="toolbar">
          <button onClick={load} disabled={loading}>
            {loading ? "Pobieram…" : "Odśwież teraz"}
          </button>
          <span>
            {data.fetchedAt
              ? `Ostatnio: ${dateLabel(data.fetchedAt)}`
              : "Oczekiwanie na dane"}
          </span>
        </div>
      </header>
      {flash && (
        <div className="flash">
          <strong>Alert</strong>
          <span>{flash}</span>
          <button onClick={() => setFlash(null)}>×</button>
        </div>
      )}
      {data.error && (
        <section className="notice">
          <strong>Nie udało się pobrać ofert</strong>
          <p>{data.error}</p>
        </section>
      )}
      <section className="dealsFeature">
        <div className="featureHead">
          <div><span className="featureIndex">OKAZJE</span><h2>Ostatnie trafienia</h2></div>
          <p>Oferty, które uruchomiły alert cenowy</p>
        </div>
        {deals.length ? <div className="dealsRail">{deals.map((deal) => (
          <a href={deal.url} target="_blank" rel="noreferrer" className="dealTile" key={deal.offerId}>
            <span className="modelTag">{deal.model}</span>
            <strong>{deal.priceLabel}</strong>
            <p>{deal.title}</p>
            <small>{deal.location} · {dateLabel(deal.notifiedAt)}</small>
          </a>
        ))}</div> : <div className="dealsEmpty">Jeszcze nie znaleziono okazji. Nowe trafienia pojawią się tutaj automatycznie.</div>}
      </section>
      <section className="controlGrid">
        <div className="panel">
          <div className="panelTitle">
            <span>01</span>
            <h2>Filtry ofert</h2>
          </div>
          <div className="fields">
            <label>
              Model
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                <option>Wszystkie modele</option>
                {[...IPHONE_MODELS, "Inny iPhone"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Cena od
              <input
                inputMode="numeric"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value.replace(/\D/g, ""))}
                placeholder="np. 500"
              />
            </label>
            <label>
              Cena do
              <input
                inputMode="numeric"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ""))}
                placeholder="np. 2000"
              />
            </label>
          </div>
          <p className="results">
            Pokazuję {visible.length} z {data.offers.length} ofert
          </p>
        </div>
        <div className="panel">
          <div className="panelTitle">
            <span>02</span>
            <h2>Alerty cenowe</h2>
          </div>
          <div className="priceRules">
            {IPHONE_MODELS.map((item) => {
              const rule = rules.find((current) => current.model === item);
              return (
                <div className="priceRule" key={item}>
                  <strong>{item}</strong>
                  <span className="currentPrice">
                    {rule ? `Ustawiono: ${rule.maxPrice.toLocaleString("pl-PL")} zł` : "Nie ustawiono"}
                  </span>
                  <input
                    inputMode="numeric"
                    value={draftPrices[item] ?? ""}
                    onChange={(e) => setDraftPrices((current) => ({
                      ...current,
                      [item]: e.target.value.replace(/\D/g, ""),
                    }))}
                    placeholder="Brak ceny"
                    aria-label={`Maksymalna cena dla ${item}`}
                  />
                  <button onClick={() => saveRule(item)} disabled={!draftPrices[item]}>
                    Zapisz
                  </button>
                  {rule && (
                    <button className="removeRule" onClick={() => removeRule(item)} aria-label={`Usuń alert dla ${item}`}>
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <button className="notify" onClick={enableNotifications}>
            Włącz powiadomienia systemowe
          </button>
        </div>
      </section>
      <section className="offers" aria-live="polite">
        {loading && !data.offers.length
          ? Array.from({ length: 8 }, (_, i) => (
              <div className="card skeleton" key={i} />
            ))
          : visible.map((offer, i) => (
              <a
                className="card"
                href={offer.url}
                target="_blank"
                rel="noreferrer"
                key={offer.id}
              >
                <div className="photo">
                  {offer.image ? (
                    <img
                      src={offer.image}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span>Brak zdjęcia</span>
                  )}
                  {i < 3 && <b>NOWE</b>}
                </div>
                <div className="cardBody">
                  <div className="modelTag">{offer.model}</div>
                  <h2>{offer.title}</h2>
                  <div className="price">{offer.price}</div>
                  <footer>
                    <span>{offer.location}</span>
                    <time>{dateLabel(offer.publishedAt)}</time>
                  </footer>
                </div>
              </a>
            ))}
      </section>
    </main>
  );
}
