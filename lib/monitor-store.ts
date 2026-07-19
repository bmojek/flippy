import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import type { Offer } from "./olx";
import { firestore } from "./firebase-admin";

const monitorRef = () => firestore().collection("flippyConfig").doc("monitor");
const rulesRef = () => firestore().collection("flippyConfig").doc("alertRules");
const offerRef = (id: string) => firestore().collection("processedOffers").doc(id);
let lockOwner: string | null = null;

export async function acquireLock() {
  const db = firestore();
  const ref = db.collection("flippyConfig").doc("monitorLock");
  const owner = crypto.randomUUID();
  const acquired = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const expiresAt = snapshot.data()?.expiresAt as Timestamp | undefined;
    if (snapshot.exists && expiresAt && expiresAt.toMillis() > Date.now()) return false;
    transaction.set(ref, { owner, expiresAt: Timestamp.fromMillis(Date.now() + 25_000) });
    return true;
  });
  if (acquired) lockOwner = owner;
  return acquired;
}

export async function releaseLock() {
  if (!lockOwner) return;
  const owner = lockOwner;
  lockOwner = null;
  const db = firestore();
  const ref = db.collection("flippyConfig").doc("monitorLock");
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.owner === owner) transaction.delete(ref);
  });
}

export async function isInitialized() {
  return (await monitorRef().get()).data()?.initialized === true;
}

export async function initialize() {
  await monitorRef().set(
    { initialized: true, initializedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
}

function offerDocument(offer: Offer, status: string) {
  return {
    offerId: offer.id, title: offer.title, model: offer.model,
    price: offer.priceValue, priceLabel: offer.price, url: offer.url,
    location: offer.location, publishedAt: offer.publishedAt,
    status, processedAt: FieldValue.serverTimestamp(),
  };
}

export async function markSeen(offer: Offer) {
  const db = firestore();
  const ref = offerRef(offer.id);
  return db.runTransaction(async (transaction) => {
    if ((await transaction.get(ref)).exists) return false;
    transaction.set(ref, offerDocument(offer, "sending"));
    return true;
  });
}

export async function markNotified(id: string) {
  await offerRef(id).set({ status: "notified", notifiedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function forget(id: string) {
  await offerRef(id).delete();
}

export async function getSignature() {
  return (await monitorRef().get()).data()?.signature as string | undefined ?? null;
}

export async function setSignature(value: string) {
  await monitorRef().set({ signature: value, checkedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function getAlertRules(): Promise<Record<string, number> | null> {
  return (await rulesRef().get()).data()?.rules as Record<string, number> | undefined ?? null;
}

export async function setAlertRules(value: Record<string, number>) {
  await rulesRef().set({ rules: value, updatedAt: FieldValue.serverTimestamp() });
}

export type Deal = { offerId:string; title:string; model:string; price:number; priceLabel:string; url:string; location:string; publishedAt:string|null; notifiedAt:string|null };
export async function getDeals(): Promise<Deal[]> {
  const snapshot = await firestore().collection("processedOffers").orderBy("notifiedAt", "desc").limit(100).get();
  return snapshot.docs.map((document) => {
    const data = document.data();
    const notifiedAt = data.notifiedAt as Timestamp | undefined;
    return { offerId:String(data.offerId ?? document.id), title:String(data.title ?? ""), model:String(data.model ?? "Inny iPhone"), price:Number(data.price ?? 0), priceLabel:String(data.priceLabel ?? `${data.price ?? 0} zł`), url:String(data.url ?? ""), location:String(data.location ?? "Lokalizacja niepodana"), publishedAt:typeof data.publishedAt === "string" ? data.publishedAt : null, notifiedAt:notifiedAt ? notifiedAt.toDate().toISOString() : null };
  });
}
