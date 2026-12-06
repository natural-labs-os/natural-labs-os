/** Natural Labs OS — Private Firebase Admin configuration. */
export function getFirebaseAdminConfig() {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  if (!projectId || !clientEmail || !privateKey ||
      !privateKey.startsWith('-----BEGIN PRIVATE KEY-----') ||
      !privateKey.endsWith('-----END PRIVATE KEY-----')) {
    throw new Error('Invalid server credential configuration');
  }
  if (process.env.VITE_FIREBASE_PROJECT_ID !== projectId) {
    throw new Error('Firebase frontend/backend project mismatch');
  }
  return { projectId, clientEmail, privateKey };
}
