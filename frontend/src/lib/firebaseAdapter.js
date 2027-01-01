import { getApp, getApps, initializeApp } from 'firebase/app';
import { get, getDatabase, ref, remove, set, update } from 'firebase/database';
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
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
};
function normalizePublicOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const candidate = value.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
    return url.origin;
  } catch {
    return '';
  }
}

const configuredShareOrigin = normalizePublicOrigin(import.meta.env.VITE_PUBLIC_APP_URL)
  || normalizePublicOrigin(__SV_PUBLIC_PRODUCTION_URL__);

const requiredConfig = ['apiKey', 'authDomain', 'projectId', 'appId'];
const configReady = requiredConfig.every(key => typeof config[key] === 'string' && config[key].trim() && !config[key].startsWith('your-'));
const configError = 'Firebase configuration is missing. Check frontend/.env.local and restart the frontend.';

function getFirebaseAuth() {
  if (!configReady) throw new Error(configError);
  const app = getApps().length ? getApp() : initializeApp(config);
  return getAuth(app);
}

function getFirebaseDatabase() {
  if (!config.databaseURL) throw new Error('Firebase Realtime Database URL is missing. Add VITE_FIREBASE_DATABASE_URL and rebuild.');
  const app = getApps().length ? getApp() : initializeApp(config);
  return getDatabase(app, config.databaseURL);
}

function requireUser() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error('Please log in again to access your secrets.');
  if (user.providerData.some(provider => provider.providerId === 'password') && !user.emailVerified) {
    throw new Error('Verify your email before using your SecretVault dashboard.');
  }
  return user;
}

const toBase64 = bytes => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  return btoa(binary);
};
const fromBase64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const randomBytes = length => crypto.getRandomValues(new Uint8Array(length));
const makeId = () => toBase64(randomBytes(24)).replace(/[+/=]/g, char => ({ '+': '-', '/': '_', '=': '' })[char]);

async function encryptJson(value, keyBytes) {
  const key = keyBytes?.type === 'secret' && keyBytes?.algorithm?.name === 'AES-GCM'
    ? keyBytes
    : await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
  const iv = randomBytes(12);
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(encrypted)) };
}

async function decryptJson(record, keyBytes) {
  const key = keyBytes?.type === 'secret' && keyBytes?.algorithm?.name === 'AES-GCM'
    ? keyBytes
    : await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(record.iv) }, key, fromBase64(record.ciphertext));
  return JSON.parse(new TextDecoder().decode(plaintext));
}

function keyStorageKey(uid, secretId) { return `secretvault-key:${uid}:${secretId}`; }
function readOwnerKey(uid, secretId) {
  const encoded = localStorage.getItem(keyStorageKey(uid, secretId));
  if (!encoded) throw new Error('This browser does not have this secret’s local encryption key. Open it on the browser where you created it.');
  return fromBase64(encoded);
}
async function secretRecord(uid, id) {
  const snapshot = await get(ref(getFirebaseDatabase(), `users/${uid}/secrets/${id}`));
  if (!snapshot.exists()) throw new Error('Secret not found.');
  return snapshot.val();
}
function toSecretSummary(record) {
  return {
    id: record.id,
    title: record.title,
    type: record.type,
    description: record.description || '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    expiresAt: record.expiresAt || null,
    status: record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now() ? 'Expired' : 'Active',
    hasShareLink: Boolean(record.shareToken),
    fileName: record.fileName || '',
  };
}

async function decryptOwnerRecord(user, record) {
  return decryptJson(record, readOwnerKey(user.uid, record.id));
}

async function createShareRecord(user, record, payload, sharePassword) {
  const token = makeId();
  let shareKey;
  let passwordSalt = null;
  if (sharePassword) {
    passwordSalt = toBase64(randomBytes(16));
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(sharePassword), 'PBKDF2', false, ['deriveKey']);
    shareKey = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromBase64(passwordSalt), iterations: 250000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  } else shareKey = randomBytes(32);
  const sealed = await encryptJson(payload, shareKey);
  const share = {
    ownerUid: user.uid,
    secretId: record.id,
    title: record.title,
    type: record.type,
    description: record.description || '',
    createdAt: new Date().toISOString(),
    expiresAt: record.expiresAt || null,
    passwordProtected: Boolean(sharePassword),
    passwordSalt,
    iv: sealed.iv,
    ciphertext: sealed.ciphertext,
  };
  await set(ref(getFirebaseDatabase(), `shares/${token}`), share);
  record.shareToken = token;
  record.updatedAt = new Date().toISOString();
  await set(ref(getFirebaseDatabase(), `users/${user.uid}/secrets/${record.id}`), record);
  const keyPart = sharePassword ? '' : `#k=${encodeURIComponent(toBase64(shareKey))}`;
  const shareOrigin = configuredShareOrigin || window.location.origin;
  return `${shareOrigin}/s/${token}${keyPart}`;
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

export async function listSecrets() {
  const user = requireUser();
  const snapshot = await get(ref(getFirebaseDatabase(), `users/${user.uid}/secrets`));
  if (!snapshot.exists()) return [];
  return Object.values(snapshot.val()).map(toSecretSummary).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function createSecret(input) {
  const user = requireUser();
  if (!input?.title?.trim()) throw new Error('Secret title is required.');
  if (input.type !== 'File' && !input.secretValue?.trim()) throw new Error('Secret value is required.');
  const id = makeId();
  const createdAt = new Date().toISOString();
  let completePayload;
  if (input.type === 'File') {
    if (!input.file) throw new Error('Choose a file to save.');
    if (input.file.size > 5 * 1024 * 1024) throw new Error('File size must be 5 MB or less.');
    completePayload = {
      fileBase64: toBase64(new Uint8Array(await input.file.arrayBuffer())),
      file: { name: input.file.name, mimeType: input.file.type || 'application/octet-stream', size: input.file.size },
    };
  } else completePayload = { secretValue: input.secretValue };
  const ownerKey = randomBytes(32);
  const sealed = await encryptJson(completePayload, ownerKey);
  const record = {
    id,
    userId: user.uid,
    title: input.title.trim(),
    type: input.type || 'Other',
    description: input.description?.trim() || '',
    fileName: input.type === 'File' ? input.file?.name || '' : '',
    iv: sealed.iv,
    ciphertext: sealed.ciphertext,
    keyVersion: 1,
    expiresAt: input.expiresAt || null,
    createdAt,
    updatedAt: createdAt,
    shareToken: null,
  };
  localStorage.setItem(keyStorageKey(user.uid, id), toBase64(ownerKey));
  try {
    await set(ref(getFirebaseDatabase(), `users/${user.uid}/secrets/${id}`), record);
    const shareUrl = await createShareRecord(user, record, completePayload, input.sharePassword);
    return { secret: toSecretSummary(record), shareUrl };
  } catch (error) {
    localStorage.removeItem(keyStorageKey(user.uid, id));
    await remove(ref(getFirebaseDatabase(), `users/${user.uid}/secrets/${id}`)).catch(() => {});
    throw error;
  }
}

export async function createShareLink(id) {
  const user = requireUser();
  const record = await secretRecord(user.uid, id);
  const payload = await decryptOwnerRecord(user, record);
  if (record.shareToken) await remove(ref(getFirebaseDatabase(), `shares/${record.shareToken}`));
  record.shareToken = null;
  const shareUrl = await createShareRecord(user, record, payload, '');
  return { shareUrl };
}

export async function revokeShareLink(id) {
  const user = requireUser();
  const record = await secretRecord(user.uid, id);
  if (record.shareToken) await remove(ref(getFirebaseDatabase(), `shares/${record.shareToken}`));
  record.shareToken = null;
  record.updatedAt = new Date().toISOString();
  await set(ref(getFirebaseDatabase(), `users/${user.uid}/secrets/${id}`), record);
}

export async function revealSecret(id) {
  const user = requireUser();
  const record = await secretRecord(user.uid, id);
  if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) throw new Error('This secret has expired.');
  return decryptOwnerRecord(user, record);
}

export async function getSecret(id) {
  const user = requireUser();
  return toSecretSummary(await secretRecord(user.uid, id));
}

export async function updateSecret(id, changes) {
  const user = requireUser();
  const record = await secretRecord(user.uid, id);
  if (!changes?.title?.trim()) throw new Error('Secret title is required.');
  record.title = changes.title.trim();
  record.description = changes.description?.trim() || '';
  record.expiresAt = changes.expiresAt || null;
  record.updatedAt = new Date().toISOString();
  await set(ref(getFirebaseDatabase(), `users/${user.uid}/secrets/${id}`), record);
  if (record.shareToken) {
    const shareRef = ref(getFirebaseDatabase(), `shares/${record.shareToken}`);
    const shareSnapshot = await get(shareRef);
    if (shareSnapshot.exists()) await update(shareRef, { title: record.title, description: record.description, expiresAt: record.expiresAt });
  }
  return { secret: toSecretSummary(record) };
}

export async function deleteSecret(id) {
  const user = requireUser();
  const record = await secretRecord(user.uid, id);
  if (record.shareToken) await remove(ref(getFirebaseDatabase(), `shares/${record.shareToken}`));
  await remove(ref(getFirebaseDatabase(), `users/${user.uid}/secrets/${id}`));
  localStorage.removeItem(keyStorageKey(user.uid, id));
}

export async function openShareLink(token, password = '') {
  if (!token) throw new Error('This share link is invalid.');
  const snapshot = await get(ref(getFirebaseDatabase(), `shares/${token}`));
  if (!snapshot.exists()) throw new Error('This link is invalid or has been revoked.');
  const share = snapshot.val();
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now()) throw new Error('This share link has expired.');
  let keyBytes;
  if (share.passwordProtected) {
    if (!password) return { passwordRequired: true };
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    keyBytes = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromBase64(share.passwordSalt), iterations: 250000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  } else {
    const key = new URLSearchParams(window.location.hash.slice(1)).get('k');
    if (!key) throw new Error('This link is missing its decryption key. Copy the complete share link and try again.');
    keyBytes = fromBase64(key);
  }
  try { return await decryptJson(share, keyBytes); }
  catch { throw new Error(share.passwordProtected ? 'Incorrect share password.' : 'This link’s decryption key is invalid.'); }
}
