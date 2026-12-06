/** Natural Labs OS — Firebase configuration. */
import { assertEnvironmentProject } from './environment-config.js';

export const appConfig = Object.freeze({
  name: import.meta.env.VITE_APP_NAME || 'Natural Labs OS',
  environment: import.meta.env.VITE_APP_ENV || '',
  isDevelopment: import.meta.env.VITE_APP_ENV === 'development',
  isProduction: import.meta.env.VITE_APP_ENV === 'production',
});

export const firebaseConfig = Object.freeze({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});

const REQUIRED_VARIABLES = Object.freeze({
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  appId: 'VITE_FIREBASE_APP_ID',
});

export function validateFirebaseConfig() {
  assertEnvironmentProject(appConfig.environment, firebaseConfig.projectId);
  const missingVariables = Object.entries(REQUIRED_VARIABLES)
    .filter(([property]) => typeof firebaseConfig[property] !== 'string' || !firebaseConfig[property].trim())
    .map(([, variable]) => variable);
  if (missingVariables.length) {
    throw new Error('[Natural Labs OS] Missing Firebase configuration: ' + missingVariables.join(', '));
  }
  return true;
}
