/** Natural Labs OS — Private Firebase Admin configuration. */
import { assertEnvironmentProject } from '../../src/config/environment-config.js';

export function getFirebaseAdminConfig() {
  const environment = process.env.VITE_APP_ENV;
  const deployment = process.env.VERCEL_ENV;
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  assertEnvironmentProject(environment, projectId);
  if (process.env.VERCEL === '1' || deployment) {
    if (deployment === 'production' ? environment !== 'production' :
        !['preview', 'development'].includes(deployment) || environment !== 'development') {
      throw new Error('Application environment does not match Vercel deployment');
    }
  } else if (environment !== 'development') {
    throw new Error('Production credentials are not permitted outside Vercel production');
  }
  if (!clientEmail || !privateKey ||
      !privateKey.startsWith('-----BEGIN PRIVATE KEY-----') ||
      !privateKey.endsWith('-----END PRIVATE KEY-----')) {
    throw new Error('Invalid server credential configuration');
  }
  if (process.env.VITE_FIREBASE_PROJECT_ID !== projectId) {
    throw new Error('Firebase frontend/backend project mismatch');
  }
  if (!clientEmail.endsWith(`@${projectId}.iam.gserviceaccount.com`)) {
    throw new Error('Firebase service account project mismatch');
  }
  return { projectId, clientEmail, privateKey };
}
