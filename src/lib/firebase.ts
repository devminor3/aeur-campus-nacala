import { initializeApp } from 'firebase/app';
import {
  FacebookAuthProvider,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { BOOTSTRAP_ADMIN_EMAIL } from '../types/repository';

const app = initializeApp(firebaseConfig);
const typedConfig = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};
export const db = getFirestore(
  app,
  typedConfig.firestoreDatabaseId || 'ai-studio-9a27c0d5-5449-428d-b09d-ab462978151b'
);
export const auth = getAuth(app);

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/gmail.send',
];

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({
  prompt: 'select_account',
});

const workspaceProvider = new GoogleAuthProvider();
SCOPES.forEach((scope) => workspaceProvider.addScope(scope));
workspaceProvider.setCustomParameters({
  prompt: 'select_account',
});

const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('email');
facebookProvider.addScope('public_profile');

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase: cliente offline.');
    }
  }
}
void testConnection();

export function initAuth(
  onUserChange: (user: User | null, accessToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUserChange(null, null);
      return;
    }
    if (!isSigningIn) {
      onUserChange(user, cachedAccessToken);
    }
  });
}

export async function googleSignIn(withWorkspaceScopes = false): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const selectedProvider = withWorkspaceScopes
      ? workspaceProvider
      : basicGoogleProvider;
    const result = await signInWithPopup(auth, selectedProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken && withWorkspaceScopes) {
      cachedAccessToken = credential.accessToken;
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (withWorkspaceScopes) {
      // Fallback to unrestricted basic Google sign-in if Workspace scopes were blocked
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/unauthorized-domain' ||
        code === 'auth/internal-error'
      ) {
        const fallbackResult = await signInWithPopup(auth, basicGoogleProvider);
        return { user: fallbackResult.user, accessToken: null };
      }
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'O navegador bloqueou a janela da Google. Permita pop-ups para este site e tente novamente.'
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function googleWorkspaceSignIn(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  return googleSignIn(true);
}

export async function facebookSignIn(): Promise<{ user: User }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, facebookProvider);
    return { user: result.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/configuration-not-found'
    ) {
      throw new Error(
        'O início de sessão com Facebook ainda não está ativado no projeto Firebase Authentication. Utilize a opção Google ou ID e Senha.'
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}
