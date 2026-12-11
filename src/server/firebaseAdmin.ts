import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { AppCheck } from 'firebase-admin/app-check';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';

export interface FirebaseAdminServices {
  auth: Auth;
  appCheck: AppCheck;
  firestore: Firestore;
}

let singleton: FirebaseAdminServices | null = null;

/**
 * Uses Application Default Credentials. On Railway, configure workload/service
 * credentials outside the repository; never commit a service-account JSON file.
 */
export function getFirebaseAdminServices(): FirebaseAdminServices {
  if (singleton) return singleton;

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    'ai-studio-applet-webapp-b8f8f';

  const app =
    getApps()[0] ??
    initializeApp({
      credential: applicationDefault(),
      projectId,
    });

  const databaseId =
    process.env.FIRESTORE_DATABASE_ID ||
    'ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a';

  singleton = {
    auth: getAuth(app),
    appCheck: getAppCheck(app),
    firestore: getFirestore(app, databaseId),
  };

  return singleton;
}
