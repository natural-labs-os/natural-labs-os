/** Natural Labs OS — Prevent cross-environment deployments at build time. */
import { defineConfig, loadEnv } from 'vite';
import { assertEnvironmentProject } from './src/config/environment-config.js';

export default defineConfig(({ mode, command }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const environment = env.VITE_APP_ENV;
  assertEnvironmentProject(environment, env.VITE_FIREBASE_PROJECT_ID);
  const deployment = process.env.VERCEL_ENV;
  if (process.env.VERCEL === '1' || deployment) {
    const expected = deployment === 'production' ? 'production' :
      ['preview', 'development'].includes(deployment) ? 'development' : null;
    if (!expected || environment !== expected) {
      throw new Error('[Natural Labs OS] Vercel environment mismatch.');
    }
    if (command === 'build' && process.env.FIREBASE_ADMIN_PROJECT_ID !== env.VITE_FIREBASE_PROJECT_ID) {
      throw new Error('[Natural Labs OS] Firebase frontend/backend project mismatch.');
    }
  } else if (environment !== 'development') {
    throw new Error('[Natural Labs OS] Local execution must use Firebase DEV.');
  }
  return {};
});
