import 'dotenv/config';
import crypto from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { PrismaPg } from '@prisma/adapter-pg';

const origin = process.env.TEST_ORIGIN || 'http://localhost:5174';
const apiOrigin = process.env.TEST_API_ORIGIN || 'http://localhost:3000';
const email = `share-link-test-${crypto.randomUUID()}@example.test`;
const password = `Test-${crypto.randomBytes(12).toString('base64url')}Aa1!`;
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
const cookieFrom = response => (response.headers.getSetCookie?.() || []).map(value => value.split(';')[0]).join('; ');
const assert = (condition, label) => { if (!condition) throw new Error(`FAILED: ${label}`); console.log(`PASS: ${label}`); };

try {
  const signup = await fetch(`${apiOrigin}/api/auth/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ fullName: 'Share Link Test', email, password, confirmPassword: password }),
  });
  const signupPayload = await signup.json().catch(() => ({}));
  assert(signup.status === 201, `signup creates isolated test account (HTTP ${signup.status}: ${signupPayload.message || 'no response message'})`);

  const csrfResponse = await fetch(`${apiOrigin}/api/auth/csrf`, { headers: { Origin: origin } });
  const csrfPayload = await csrfResponse.json();
  const csrfCookie = cookieFrom(csrfResponse);
  const login = await fetch(`${apiOrigin}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: csrfCookie, 'X-CSRF-Token': csrfPayload.csrfToken },
    body: JSON.stringify({ email, password }),
  });
  assert(login.status === 200, 'login sets authenticated session');
  const cookies = `${csrfCookie}; ${cookieFrom(login)}`;
  const protectedHeaders = { Origin: origin, Cookie: cookies, 'X-CSRF-Token': csrfPayload.csrfToken };

  const plainValue = `share-link-secret-${crypto.randomUUID()}`;
  const created = await fetch(`${apiOrigin}/api/secrets`, {
    method: 'POST', headers: { ...protectedHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Share link test', type: 'Other', secretValue: plainValue }),
  });
  const createdPayload = await created.json();
  assert(created.status === 201 && createdPayload.shareUrl, 'Create Link saves secret and returns share URL');
  const token = new URL(createdPayload.shareUrl).pathname.split('/').at(-1);
  const publicOpen = await fetch(`${apiOrigin}/api/public/secrets/${token}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const publicPayload = await publicOpen.json();
  assert(publicOpen.status === 200 && publicPayload.secretValue === plainValue, 'password-free link reveals the saved secret');

  const protectedCreate = await fetch(`${apiOrigin}/api/secrets`, {
    method: 'POST', headers: { ...protectedHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Password link test', type: 'Password', secretValue: 'private-passphrase-value', sharePassword: 'Separate-Share-Password-42!' }),
  });
  const protectedPayload = await protectedCreate.json();
  const protectedToken = new URL(protectedPayload.shareUrl).pathname.split('/').at(-1);
  const needsPassword = await fetch(`${apiOrigin}/api/public/secrets/${protectedToken}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert(needsPassword.status === 401 && (await needsPassword.json()).passwordRequired, 'password-protected link asks for password');
  const wrongPassword = await fetch(`${apiOrigin}/api/public/secrets/${protectedToken}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'wrong-password' }) });
  assert(wrongPassword.status === 401, 'wrong share password is rejected');
  const rightPassword = await fetch(`${apiOrigin}/api/public/secrets/${protectedToken}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'Separate-Share-Password-42!' }) });
  assert(rightPassword.status === 200 && (await rightPassword.json()).secretValue === 'private-passphrase-value', 'correct share password reveals the secret');

  const fileForm = new FormData();
  fileForm.append('title', 'Shared file test'); fileForm.append('type', 'File'); fileForm.append('file', new Blob([Buffer.from('encrypted-share-file')], { type: 'text/plain' }), 'share-test.txt');
  const fileCreate = await fetch(`${apiOrigin}/api/secrets`, { method: 'POST', headers: protectedHeaders, body: fileForm });
  const filePayload = await fileCreate.json();
  const fileToken = new URL(filePayload.shareUrl).pathname.split('/').at(-1);
  const fileOpen = await fetch(`${apiOrigin}/api/public/secrets/${fileToken}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const sharedFile = await fileOpen.json();
  assert(fileCreate.status === 201 && fileOpen.status === 200 && Buffer.from(sharedFile.fileBase64, 'base64').toString() === 'encrypted-share-file', 'share link downloads the encrypted-at-rest file content');

  const secretId = createdPayload.secret.id;
  const revoked = await fetch(`${apiOrigin}/api/secrets/${secretId}/share/revoke`, { method: 'POST', headers: { ...protectedHeaders, 'Content-Type': 'application/json' }, body: '{}' });
  const revokedOpen = await fetch(`${apiOrigin}/api/public/secrets/${token}/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert(revoked.status === 200 && revokedOpen.status === 404, 'owner revocation blocks the public link');
} finally {
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
}
