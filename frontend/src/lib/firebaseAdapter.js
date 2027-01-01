import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const requiredConfig = ['apiKey', 'authDomain', 'projectId', 'appId'];
const configReady = requiredConfig.every(key => typeof config[key] === 'string' && config[key].trim() && !config[key].startsWith('your-'));
const configError = 'Firebase configuration is missing. Check frontend/.env.local and restart the frontend.';

function getFirebaseAuth() {
  if (!configReady) throw new Error(configError);
  const app = getApps().length ? getApp() : initializeApp(config);
  return getAuth(app);
}

function toAppUser(user) {
  if (!user) return null;
  return {
    id: user.uid,
    uid: user.uid,
    name: user.displayName || user.email?.split('@')[0] || 'SecretVault user',
    email: user.email || '',
    loginIdentifier: user.email || '',
  };
}

let firstAuthState;
function getCurrentUser() {
  const auth = getFirebaseAuth();
  if (!firstAuthState) {
    firstAuthState = new Promise(resolve => {
      const unsubscribe = onAuthStateChanged(auth, user => {
        unsubscribe();
        if (user?.email && !user.emailVerified && user.providerData.some(provider => provider.providerId === 'password')) {
          signOut(auth).finally(() => resolve(null));
          return;
        }
        resolve(toAppUser(user));
      }, () => {
        unsubscribe();
        resolve(null);
      });
    });
  }
  return firstAuthState;
}

async function login({ identifier, password }) {
  if (!identifier?.trim() || !password) throw new Error('Enter your email and password.');
  const auth = getFirebaseAuth();
  const credential = await signInWithEmailAndPassword(auth, identifier.trim(), password);
  if (!credential.user.emailVerified) {
    await signOut(auth);
    const error = new Error('Verify your email address using the link sent after signup, then log in again.');
    error.code = 'auth/email-not-verified';
    throw error;
  }
  return toAppUser(credential.user);
}

async function signup({ name, identifier, password }) {
  if (!name?.trim() || !identifier?.trim() || !password) throw new Error('Enter your name, email, and password.');
  const auth = getFirebaseAuth();
  const credential = await createUserWithEmailAndPassword(auth, identifier.trim(), password);
  try {
    await updateProfile(credential.user, { displayName: name.trim() });
    await sendEmailVerification(credential.user, {
      url: new URL('/login', window.location.origin).toString(),
      handleCodeInApp: false,
    });
  } finally {
    await signOut(auth);
  }
  return toAppUser(credential.user);
}

async function resendVerificationEmail({ identifier, password }) {
  if (!identifier?.trim() || !password) throw new Error('Enter your email and password first.');
  const auth = getFirebaseAuth();
  const credential = await signInWithEmailAndPassword(auth, identifier.trim(), password);
  try {
    if (credential.user.emailVerified) throw new Error('This email is already verified. You can log in now.');
    await sendEmailVerification(credential.user, {
      url: new URL('/login', window.location.origin).toString(),
      handleCodeInApp: false,
    });
  } finally {
    await signOut(auth);
  }
}

async function loginWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(getFirebaseAuth(), provider);
  return toAppUser(credential.user);
}

async function logout() {
  await signOut(getFirebaseAuth());
}

async function requestPasswordReset(identifier) {
  if (!identifier?.trim()) throw new Error('Enter your registered email address.');
  await sendPasswordResetEmail(getFirebaseAuth(), identifier.trim(), {
    url: new URL('/login', window.location.origin).toString(),
    handleCodeInApp: false,
  });
}

export { getCurrentUser, login, loginWithGoogle, signup, resendVerificationEmail, logout, requestPasswordReset };

// Secret storage and sharing need a Firebase database/storage design. Keep these
// unavailable instead of pretending data was saved before that integration exists.
const secretsNotConnected = async () => {
  throw new Error('Secret storage is not connected yet. Configure Firebase Database and Storage before using this feature.');
};
export const listSecrets = secretsNotConnected;
export const createSecret = secretsNotConnected;
export const createShareLink = secretsNotConnected;
export const revokeShareLink = secretsNotConnected;
export const revealSecret = secretsNotConnected;
export const getSecret = secretsNotConnected;
export const updateSecret = secretsNotConnected;
export const deleteSecret = secretsNotConnected;
export const openShareLink = secretsNotConnected;
