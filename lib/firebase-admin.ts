import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

function privateKey() {
  const value = process.env.FIREBASE_PRIVATE_KEY;
  if (!value) throw new Error("Brak FIREBASE_PRIVATE_KEY.");
  return value.replace(/\\n/g, "\n");
}

export function firestore() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  if (!projectId || !clientEmail) {
    throw new Error("Brak FIREBASE_PROJECT_ID lub FIREBASE_CLIENT_EMAIL.");
  }
  const app = getApps()[0] ?? initializeApp({
    credential: cert({ projectId, clientEmail, privateKey: privateKey() }),
  });
  return getFirestore(app);
}
