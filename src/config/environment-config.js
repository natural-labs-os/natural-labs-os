/** Natural Labs OS — Shared public environment policy. */
export const FIREBASE_PROJECTS = Object.freeze({
  development: 'natural-labs-os',
  production: 'natural-labs-os-prod',
});

export function assertEnvironmentProject(environment, projectId) {
  if (!Object.hasOwn(FIREBASE_PROJECTS, environment)) {
    throw new Error('[Natural Labs OS] Invalid VITE_APP_ENV.');
  }
  if (projectId !== FIREBASE_PROJECTS[environment]) {
    throw new Error('[Natural Labs OS] Firebase project does not match environment.');
  }
}
