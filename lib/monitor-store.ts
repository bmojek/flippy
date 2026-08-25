import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Offer } from "./olx";

type StoredOffer = {
  offerId: string;
  title: string;
  model: string;
  price: number | null;
  priceLabel: string;
  url: string;
  location: string;
  publishedAt: string | null;
  status: string;
  processedAt: string;
  notifiedAt?: string;
};

type Store = {
  initialized: boolean;
  signature: string | null;
  alertRules: Record<string, number>;
  processedOffers: Record<string, StoredOffer>;
};

const dataDirectory = path.join(process.cwd(), "data");
const storePath = path.join(dataDirectory, "flippy.json");
let writeQueue = Promise.resolve();

const emptyStore = (): Store => ({
  initialized: false,
  signature: null,
  alertRules: {},
  processedOffers: {},
});

async function readStore(): Promise<Store> {
  try {
    const value = JSON.parse(await readFile(storePath, "utf8")) as Partial<Store>;
    return {
      initialized: value.initialized === true,
      signature: typeof value.signature === "string" ? value.signature : null,
      alertRules: value.alertRules ?? {},
      processedOffers: value.processedOffers ?? {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return emptyStore();
  }
}

async function writeStore(store: Store) {
  await mkdir(dataDirectory, { recursive: true });
  const temporaryPath = `${storePath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  await rename(temporaryPath, storePath);
}

async function updateStore(update: (store: Store) => void) {
  const operation = writeQueue.then(async () => {
    const store = await readStore();
    update(store);
    await writeStore(store);
  });
  writeQueue = operation.catch(() => undefined);
  await operation;
}

export async function isInitialized() {
  return (await readStore()).initialized;
}

export async function initialize() {
  await updateStore((store) => { store.initialized = true; });
}

function offerDocument(offer: Offer, status: string): StoredOffer {
  return {
    offerId: offer.id, title: offer.title, model: offer.model,
    price: offer.priceValue, priceLabel: offer.price, url: offer.url,
    location: offer.location, publishedAt: offer.publishedAt,
    status, processedAt: new Date().toISOString(),
  };
}

export async function markSeen(offer: Offer) {
  let marked = false;
  const operation = writeQueue.then(async () => {
    const store = await readStore();
    if (store.processedOffers[offer.id]) return;
    store.processedOffers[offer.id] = offerDocument(offer, "sending");
    marked = true;
    await writeStore(store);
  });
  writeQueue = operation.catch(() => undefined);
  await operation;
  return marked;
}

export async function markNotified(id: string) {
  await updateStore((store) => {
    const offer = store.processedOffers[id];
    if (offer) {
      offer.status = "notified";
      offer.notifiedAt = new Date().toISOString();
    }
  });
}

export async function forget(id: string) {
  await updateStore((store) => { delete store.processedOffers[id]; });
}

export async function getSignature() {
  return (await readStore()).signature;
}

export async function setSignature(value: string) {
  await updateStore((store) => { store.signature = value; });
}

export async function getAlertRules(): Promise<Record<string, number> | null> {
  const rules = (await readStore()).alertRules;
  return Object.keys(rules).length ? rules : null;
}

export async function setAlertRules(value: Record<string, number>) {
  await updateStore((store) => { store.alertRules = value; });
}

export type Deal = { offerId:string; title:string; model:string; price:number; priceLabel:string; url:string; location:string; publishedAt:string|null; notifiedAt:string|null };
export async function getDeals(): Promise<Deal[]> {
  const offers = Object.values((await readStore()).processedOffers);
  return offers
    .filter((offer) => offer.status === "notified")
    .sort((a, b) => (b.notifiedAt ?? "").localeCompare(a.notifiedAt ?? ""))
    .slice(0, 100)
    .map((offer) => ({
      offerId: offer.offerId,
      title: offer.title,
      model: offer.model,
      price: offer.price ?? 0,
      priceLabel: offer.priceLabel,
      url: offer.url,
      location: offer.location,
      publishedAt: offer.publishedAt,
      notifiedAt: offer.notifiedAt ?? null,
    }));
}
