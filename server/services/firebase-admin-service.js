/** Natural Labs OS — Server-only Firebase Admin singleton. */
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminConfig } from '../config/firebase-admin-config.js';

export function getFirebaseAdminServices() {
  const config = getFirebaseAdminConfig();
  const name = 'natural-labs-os-admin';
  const app = getApps().find(item => item.name === name) ?? initializeApp({
    credential: cert(config), projectId: config.projectId,
  }, name);
  if (app.options.projectId !== config.projectId) throw new Error('Firebase project mismatch');
  return { auth: getAuth(app), firestore: getFirestore(app) };
}
