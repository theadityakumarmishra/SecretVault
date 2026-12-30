import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { PrismaClient, Prisma } from './generated/prisma/client.ts';
import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';

const app = express();
const port = Number(process.env.PORT) || 3000;
const appOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
const configuredOrigins = appOrigin.split(',').map(origin => origin.trim()).filter(Boolean);
const isProduction = process.env.NODE_ENV === 'production';
const sameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '1h';
const sessionCookieName = 'secretvault_session';
const csrfCookieName = 'secretvault_csrf';
const sessionMaxAgeMs = Number(process.env.JWT_COOKIE_MAX_AGE_MS) || 60 * 60 * 1000;
const jwtSecret = process.env.JWT_SECRET;
const encryptionKeyVersion = process.env.SECRET_KEY_VERSION || 'v1';
const encryptionKey = process.env.SECRET_ENCRYPTION_KEY
  ? Buffer.from(process.env.SECRET_ENCRYPTION_KEY, 'base64')
  : null;
const secretTypes = ['API Key', 'Password', 'Private URL / Link', 'Database Credentials', 'Other', 'File'];
const isAllowedOrigin = origin => configuredOrigins.includes(origin) || (!isProduction && /^http:\/\/localhost:\d+$/.test(origin));

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing. Set it in backend/.env.');
}
if (!jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
  throw new Error('JWT_SECRET is missing or too short. Set a random secret of at least 32 characters in backend/.env.');
}
if (!encryptionKey || encryptionKey.length !== 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(process.env.SECRET_ENCRYPTION_KEY || '')) {
  throw new Error('SECRET_ENCRYPTION_KEY must be a base64-encoded 32-byte key in backend/.env.');
}
if (!/^[A-Za-z0-9_-]{1,16}$/.test(encryptionKeyVersion)) {
  throw new Error('SECRET_KEY_VERSION must contain 1-16 letters, numbers, underscores, or hyphens.');
}
if (!['lax', 'strict', 'none'].includes(sameSite) || (sameSite === 'none' && !isProduction)) {
  throw new Error('COOKIE_SAME_SITE must be lax or strict for this deployment.');
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite,
  path: '/',
};

app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || isAllowedOrigin(origin)),
  credentials: true,
}));
app.use(express.json({ limit: '64kb' }));

function readCookies(request) {
  const cookieHeader = request.headers.cookie || '';
  return Object.fromEntries(cookieHeader.split(';').map(part => {
    const separator = part.indexOf('=');
    if (separator < 0) return ['', ''];
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try { return [key, decodeURIComponent(value)]; } catch { return [key, value]; }
  }).filter(([key]) => key));
}

function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireCsrf(request, response, next) {
  const cookieToken = readCookies(request)[csrfCookieName];
  const headerToken = request.get('x-csrf-token');
  const requestOrigin = request.get('origin');
  if ((requestOrigin && !isAllowedOrigin(requestOrigin)) || !safeEqual(cookieToken, headerToken)) {
    return response.status(403).json({ success: false, message: 'Security check failed. Refresh the page and try again.' });
  }
  next();
}

async function requireAuth(request, response, next) {
  const token = readCookies(request)[sessionCookieName];
  if (!token) return response.status(401).json({ success: false, message: 'Please log in to continue.' });
  let claims;
  try {
    claims = jwt.verify(token, jwtSecret, { issuer: 'secretvault', audience: 'secretvault-web' });
  } catch {
    return response.status(401).json({ success: false, message: 'Please log in to continue.' });
  }
  if (typeof claims !== 'object' || typeof claims.sub !== 'string') {
    return response.status(401).json({ success: false, message: 'Please log in to continue.' });
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, name: true, email: true },
    });
    if (!user) return response.status(401).json({ success: false, message: 'Please log in to continue.' });
    request.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please try again in 15 minutes.' },
});
const secretReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many secret requests. Please wait and try again.' },
});
const secretWriteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many secret changes. Please wait and try again.' },
});
const publicShareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many link attempts. Please wait and try again.' },
});
const secretFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 8, fieldSize: 16 * 1024 },
}).single('file');

function encryptSecretValue(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const plaintext = Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    encryptedValue: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion: encryptionKeyVersion,
  };
}

function decryptSecretValue(secret) {
  if (secret.keyVersion !== encryptionKeyVersion) throw new Error('Unsupported encryption key version');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(secret.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(secret.authTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(secret.encryptedValue, 'base64')),
    decipher.final(),
  ]);
}

const secretMetadataSelect = {
  id: true,
  title: true,
  type: true,
  description: true,
  fileName: true,
  fileMimeType: true,
  shareTokenHash: true,
  shareRevokedAt: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
};

function publicSecret(secret) {
  const { shareTokenHash, shareRevokedAt, ...safeSecret } = secret;
  const expired = Boolean(secret.expiresAt && secret.expiresAt <= new Date());
  return {
    ...safeSecret,
    hasShareLink: Boolean(shareTokenHash && !shareRevokedAt && !expired),
    status: expired ? 'Expired' : 'Active',
  };
}

function createShareToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: crypto.createHash('sha256').update(token).digest('hex') };
}

function getShareUrl(request, token) {
  const origin = request.get('origin');
  const safeOrigin = origin && isAllowedOrigin(origin) ? origin : configuredOrigins[0] || 'http://localhost:5173';
  return new URL(`/s/${token}`, safeOrigin).toString();
}

function parsedExpiry(value) {
  if (value === undefined || value === null) return { valid: true, date: null };
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date <= new Date()) return { valid: false, date: null };
  return { valid: true, date };
}

const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must contain at least 2 characters.').max(80, 'Full name must be 80 characters or fewer.'),
  email: z.string().trim().email('Enter a valid email address.').max(254, 'Email is too long.').transform(value => value.toLowerCase()),
  password: z.string()
    .min(10, 'Password must be at least 10 characters long.')
    .max(72, 'Password must be 72 characters or fewer.')
    .refine(value => /[a-z]/.test(value), 'Password must include a lowercase letter.')
    .refine(value => /[A-Z]/.test(value), 'Password must include an uppercase letter.')
    .refine(value => /\d/.test(value), 'Password must include a number.')
    .refine(value => /[^A-Za-z0-9]/.test(value), 'Password must include a symbol.')
    .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long for secure hashing.'),
  confirmPassword: z.string().min(1, 'Confirm your password.'),
}).superRefine((data, context) => {
  if (data.password !== data.confirmPassword) {
    context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254, 'Email is too long.').transform(value => value.toLowerCase()),
  password: z.string().min(1, 'Enter your password.').max(72, 'Password is too long.'),
});

const createSecretSchema = z.object({
  title: z.string().trim().min(1, 'Secret title is required.').max(120, 'Secret title must be 120 characters or fewer.'),
  type: z.enum(secretTypes),
  secretValue: z.string().max(10000, 'Secret value must be 10,000 characters or fewer.')
    .refine(value => value.trim().length > 0, 'Secret value is required.').optional(),
  description: z.string().trim().max(1000, 'Description must be 1,000 characters or fewer.').optional(),
  expiresAt: z.union([z.string().max(64), z.null()]).optional(),
  sharePassword: z.string().min(8, 'Share password must contain at least 8 characters.').max(72, 'Share password must be 72 characters or fewer.').optional(),
}).strict();

const updateSecretSchema = z.object({
  title: z.string().trim().min(1, 'Secret title is required.').max(120, 'Secret title must be 120 characters or fewer.').optional(),
  description: z.union([z.string().trim().max(1000, 'Description must be 1,000 characters or fewer.'), z.null()]).optional(),
  expiresAt: z.union([z.string().max(64), z.null()]).optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Provide at least one field to update.');

app.get('/api/health', async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ success: true, databaseConnected: true, message: 'SecretVault API and database are available.' });
  } catch {
    response.status(503).json({ success: false, databaseConnected: false, message: 'Database is unavailable.' });
  }
});

app.get('/api/auth/csrf', (_request, response) => {
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  response.cookie(csrfCookieName, csrfToken, { ...cookieOptions, maxAge: 30 * 60 * 1000 });
  response.set('Cache-Control', 'no-store');
  return response.json({ success: true, csrfToken });
});

// Existing signup endpoint remains unchanged and still stores only a bcrypt hash; secrets use a separate route.
app.post('/api/auth/signup', async (request, response, next) => {
  const result = signupSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({
      success: false,
      message: 'Please check the signup details and try again.',
      errors: result.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }

  const { fullName, email, password } = result.data;
  try {
    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) return response.status(409).json({ success: false, message: 'An account with this email already exists.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { name: fullName, email, password: passwordHash },
      select: { id: true, name: true, email: true, createdAt: true },
    });
    return response.status(201).json({ success: true, message: 'Account created successfully. Please log in.', user });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return response.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }
    next(error);
  }
});

app.post('/api/auth/login', loginLimiter, requireCsrf, async (request, response, next) => {
  const result = loginSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({
      success: false,
      message: 'Enter a valid email and password.',
      errors: result.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: result.data.email },
      select: { id: true, name: true, email: true, password: true },
    });
    const passwordMatches = user && await bcrypt.compare(result.data.password, user.password);
    if (!passwordMatches) return response.status(401).json({ success: false, message: 'Email or password is incorrect.' });

    const token = jwt.sign({}, jwtSecret, {
      subject: user.id,
      expiresIn: jwtExpiresIn,
      issuer: 'secretvault',
      audience: 'secretvault-web',
    });
    response.cookie(sessionCookieName, token, { ...cookieOptions, maxAge: sessionMaxAgeMs });
    response.set('Cache-Control', 'no-store');
    return response.json({
      success: true,
      message: 'Logged in successfully.',
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/me', requireAuth, (request, response) => {
  response.set('Cache-Control', 'no-store');
  response.json({ success: true, user: request.user });
});

app.post('/api/auth/logout', requireCsrf, (request, response) => {
  response.clearCookie(sessionCookieName, cookieOptions);
  response.clearCookie(csrfCookieName, cookieOptions);
  response.set('Cache-Control', 'no-store');
  response.json({ success: true, message: 'Logged out successfully.' });
});

app.post('/api/secrets', secretWriteLimiter, requireAuth, requireCsrf, secretFileUpload, async (request, response, next) => {
  const result = createSecretSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({
      success: false,
      message: 'Please check the secret details and try again.',
      errors: result.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }
  const fileUpload = request.file;
  if (result.data.type === 'File' && !fileUpload) {
    return response.status(400).json({ success: false, message: 'Choose a file to save.' });
  }
  if (result.data.type !== 'File' && fileUpload) {
    return response.status(400).json({ success: false, message: 'Files must use the File secret type.' });
  }
  if (result.data.type !== 'File' && !result.data.secretValue?.trim()) {
    return response.status(400).json({ success: false, message: 'Secret value is required.' });
  }
  if (result.data.type === 'Private URL / Link') {
    try {
      const url = new URL(result.data.secretValue);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid protocol');
    } catch {
      return response.status(400).json({ success: false, message: 'Enter a valid http or https link.' });
    }
  }
  const expiresAt = parsedExpiry(result.data.expiresAt);
  if (!expiresAt.valid) return response.status(400).json({ success: false, message: 'Expiry must be a valid future date.' });

  try {
    const encrypted = encryptSecretValue(fileUpload ? fileUpload.buffer : result.data.secretValue);
    const share = createShareToken();
    const sharePasswordHash = result.data.sharePassword
      ? await bcrypt.hash(result.data.sharePassword, 12)
      : null;
    const fileName = fileUpload
      ? path.basename(fileUpload.originalname).replace(/[\x00-\x1F<>:"/\\|?*]/g, '_').trim().slice(0, 255) || 'secret-file'
      : null;
    const secret = await prisma.secret.create({
      data: {
        userId: request.user.id,
        title: result.data.title,
        type: result.data.type,
        ...encrypted,
        shareTokenHash: share.hash,
        sharePasswordHash,
        fileName,
        fileMimeType: fileUpload ? fileUpload.mimetype.slice(0, 127) : null,
        description: result.data.description || null,
        expiresAt: expiresAt.date,
      },
      select: secretMetadataSelect,
    });
    response.status(201).set('Cache-Control', 'no-store').json({ success: true, secret: publicSecret(secret), shareUrl: getShareUrl(request, share.token) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/secrets/:id/share', secretWriteLimiter, requireAuth, requireCsrf, async (request, response, next) => {
  try {
    const existing = await prisma.secret.findFirst({
      where: { id: request.params.id, userId: request.user.id },
      select: { id: true, expiresAt: true },
    });
    if (!existing) return response.status(404).json({ success: false, message: 'Secret not found.' });
    if (existing.expiresAt && existing.expiresAt <= new Date()) return response.status(410).json({ success: false, message: 'This secret has expired.' });
    const share = createShareToken();
    const updated = await prisma.secret.updateMany({
      where: { id: existing.id, userId: request.user.id },
      data: { shareTokenHash: share.hash, shareRevokedAt: null },
    });
    if (!updated.count) return response.status(404).json({ success: false, message: 'Secret not found.' });
    response.set('Cache-Control', 'no-store').json({ success: true, shareUrl: getShareUrl(request, share.token) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/secrets/:id/share/revoke', secretWriteLimiter, requireAuth, requireCsrf, async (request, response, next) => {
  try {
    const updated = await prisma.secret.updateMany({
      where: { id: request.params.id, userId: request.user.id, shareTokenHash: { not: null }, shareRevokedAt: null },
      data: { shareRevokedAt: new Date() },
    });
    if (!updated.count) return response.status(404).json({ success: false, message: 'Active share link not found.' });
    response.json({ success: true, message: 'Share link revoked.' });
  } catch (error) {
    next(error);
  }
});

app.post('/api/public/secrets/:token/open', publicShareLimiter, async (request, response, next) => {
  const token = request.params.token;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return response.status(404).json({ success: false, message: 'This share link is invalid or unavailable.' });
  }
  try {
    const secret = await prisma.secret.findUnique({
      where: { shareTokenHash: crypto.createHash('sha256').update(token).digest('hex') },
      select: { encryptedValue: true, iv: true, authTag: true, keyVersion: true, fileName: true, fileMimeType: true, expiresAt: true, sharePasswordHash: true, shareRevokedAt: true },
    });
    if (!secret || secret.shareRevokedAt || (secret.expiresAt && secret.expiresAt <= new Date())) {
      return response.status(404).json({ success: false, message: 'This share link is expired or unavailable.' });
    }
    if (secret.sharePasswordHash) {
      const password = request.body?.password;
      if (typeof password !== 'string' || !password) {
        return response.status(401).json({ success: false, passwordRequired: true, message: 'Enter the share password to open this secret.' });
      }
      if (Buffer.byteLength(password, 'utf8') > 72 || !await bcrypt.compare(password, secret.sharePasswordHash)) {
        return response.status(401).json({ success: false, passwordRequired: true, message: 'Share password is incorrect.' });
      }
    }
    const plaintext = decryptSecretValue(secret);
    response.set('Cache-Control', 'no-store');
    if (secret.fileName) {
      return response.json({ success: true, file: { name: secret.fileName, mimeType: secret.fileMimeType || 'application/octet-stream' }, fileBase64: plaintext.toString('base64') });
    }
    return response.json({ success: true, secretValue: plaintext.toString('utf8') });
  } catch (error) {
    next(error);
  }
});

app.get('/api/secrets', secretReadLimiter, requireAuth, async (request, response, next) => {
  try {
    const secrets = await prisma.secret.findMany({
      where: { userId: request.user.id },
      orderBy: { createdAt: 'desc' },
      select: secretMetadataSelect,
    });
    response.set('Cache-Control', 'no-store').json({ success: true, secrets: secrets.map(publicSecret) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/secrets/:id', secretReadLimiter, requireAuth, async (request, response, next) => {
  try {
    const secret = await prisma.secret.findFirst({
      where: { id: request.params.id, userId: request.user.id },
      select: secretMetadataSelect,
    });
    if (!secret) return response.status(404).json({ success: false, message: 'Secret not found.' });
    response.set('Cache-Control', 'no-store').json({ success: true, secret: publicSecret(secret) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/secrets/:id/reveal', secretReadLimiter, requireAuth, requireCsrf, async (request, response, next) => {
  try {
    const secret = await prisma.secret.findFirst({
      where: { id: request.params.id, userId: request.user.id },
      select: { encryptedValue: true, iv: true, authTag: true, keyVersion: true, fileName: true, fileMimeType: true, expiresAt: true },
    });
    if (!secret) return response.status(404).json({ success: false, message: 'Secret not found.' });
    if (secret.expiresAt && secret.expiresAt <= new Date()) {
      return response.status(410).json({ success: false, message: 'This secret has expired.' });
    }
    const plaintext = decryptSecretValue(secret);
    response.set('Cache-Control', 'no-store');
    if (secret.fileName) {
      return response.json({
        success: true,
        file: { name: secret.fileName, mimeType: secret.fileMimeType || 'application/octet-stream' },
        fileBase64: plaintext.toString('base64'),
      });
    }
    return response.json({ success: true, secretValue: plaintext.toString('utf8') });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/secrets/:id', secretWriteLimiter, requireAuth, requireCsrf, async (request, response, next) => {
  const result = updateSecretSchema.safeParse(request.body);
  if (!result.success) {
    return response.status(400).json({
      success: false,
      message: 'Please check the update details and try again.',
      errors: result.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }
  const data = { ...result.data };
  if (Object.hasOwn(data, 'expiresAt')) {
    const expiresAt = parsedExpiry(data.expiresAt);
    if (!expiresAt.valid) return response.status(400).json({ success: false, message: 'Expiry must be a valid future date.' });
    data.expiresAt = expiresAt.date;
  }
  if (Object.hasOwn(data, 'description') && data.description === '') data.description = null;

  try {
    const ownedSecret = await prisma.secret.findFirst({
      where: { id: request.params.id, userId: request.user.id },
      select: { id: true },
    });
    if (!ownedSecret) return response.status(404).json({ success: false, message: 'Secret not found.' });
    const secret = await prisma.secret.update({
      where: { id: ownedSecret.id },
      data,
      select: secretMetadataSelect,
    });
    response.set('Cache-Control', 'no-store').json({ success: true, secret: publicSecret(secret) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/secrets/:id', secretWriteLimiter, requireAuth, requireCsrf, async (request, response, next) => {
  try {
    const result = await prisma.secret.deleteMany({
      where: { id: request.params.id, userId: request.user.id },
    });
    if (result.count === 0) return response.status(404).json({ success: false, message: 'Secret not found.' });
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return response.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge ? 'File size must be 5 MB or less.' : 'Only one file of up to 5 MB can be uploaded.',
    });
  }
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ success: false, message: 'Request is too large.' });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return response.status(400).json({ success: false, message: 'Request body must be valid JSON.' });
  }
  // Log only a generic error code; request bodies, emails, passwords and tokens stay private.
  console.error('API request failed:', error?.code || error?.name || 'UnknownError');
  return response.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
});

const server = app.listen(port, () => {
  console.log(`SecretVault API listening on http://localhost:${port}`);
});

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
