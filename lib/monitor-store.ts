import "server-only";
import type { Offer } from "./olx";
import initialData from "../data/flippy.json";

type Store = {
  initialized: boolean;
  signature: string | null;
  alertRules: Record<string, number>;
  seenOfferIds: Set<string>;
};

const store: Store = {
  initialized: initialData.initialized,
  signature: initialData.signature,
  alertRules: { ...initialData.alertRules },
  seenOfferIds: new Set(),
};

export async function isInitialized() {
  return store.initialized;
}

export async function initialize() {
  store.initialized = true;
}

export async function markSeen(offer: Offer) {
  if (store.seenOfferIds.has(offer.id)) return false;
  store.seenOfferIds.add(offer.id);
  return true;
}

export async function forget(id: string) {
  store.seenOfferIds.delete(id);
}

export async function getSignature() {
  return store.signature;
}

export async function setSignature(value: string) {
  store.signature = value;
}

export async function getAlertRules(): Promise<Record<string, number> | null> {
  const rules = store.alertRules;
  return Object.keys(rules).length ? rules : null;
}

export async function setAlertRules(value: Record<string, number>) {
  store.alertRules = { ...value };
}

export type Deal = { offerId:string; title:string; model:string; price:number; priceLabel:string; url:string; location:string; publishedAt:string|null; notifiedAt:string|null };
export async function getDeals(): Promise<Deal[]> {
  return [];
}
