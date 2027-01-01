// Firebase integration point. Replace these functions with Firebase Auth,
// Firestore, and Storage calls when the Firebase project is ready.
const message = 'Firebase is not connected yet. Add your Firebase project configuration to frontend/.env.local and connect this action in src/lib/firebaseAdapter.js.';
const pending = async () => { throw new Error(message); };

export const getCurrentUser = pending;
export const login = pending;
export const loginWithGoogle = pending;
export const signup = pending;
export const logout = pending;
export const requestPasswordReset = pending;
export const resetPassword = pending;
export const listSecrets = pending;
export const createSecret = pending;
export const createShareLink = pending;
export const revokeShareLink = pending;
export const revealSecret = pending;
export const getSecret = pending;
export const updateSecret = pending;
export const deleteSecret = pending;
export const openShareLink = pending;
