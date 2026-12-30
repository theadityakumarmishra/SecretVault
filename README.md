# SecretVault

Project code is separated into two folders:

- `frontend/` — React and Vite app.
- `backend/` — Express API, Prisma schema and migrations, and PostgreSQL integration.

## Run locally (Windows PowerShell)

Use two PowerShell windows from the project root.

### 1. Start the backend

```powershell
cd backend
npm install
npm run dev
```

The API listens on `http://localhost:3000`.

### 2. Start the frontend

In another PowerShell window:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in that terminal. The Vite config forwards `/api` requests to the backend on port 3000.

## PostgreSQL and Prisma

1. Start PostgreSQL and create the `secretvault` database.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` and the required secrets there. Do not commit `.env`.
3. From `backend/`, run:

```powershell
npm run prisma:generate
npm run prisma:migrate -- --name init
```

The existing migration history includes the `User`, encrypted `Secret`, file metadata, and share-link fields. On an already migrated database, use `npm run prisma:migrate` only when adding a new schema change.

## Signup, login, and secrets

Signup and login use the Express API and Prisma Client. Secret values and file contents are encrypted with AES-256-GCM before storage. Share links use a random bearer token; PostgreSQL stores its hash. Share passwords are optional and stored as bcrypt hashes. Recipients open the `/s/<token>` page, then choose **Open secret**. Text secrets can be copied; common image, PDF, and text files can be previewed, and files can be downloaded. The owner can refresh or revoke a link from the Dashboard. Link expiry is enforced by the API.

The frontend and backend are independent packages. Install dependencies from the folder you are running. Backend environment variables are loaded from `backend/.env` when commands run from `backend/`.

## Vercel environment settings

Configure these on the **backend** Vercel project (never in frontend `VITE_*` variables):

- `DATABASE_URL` — PostgreSQL connection string.
- `JWT_SECRET` — long, random signing secret.
- `SECRET_ENCRYPTION_KEY` — base64-encoded 32-byte key. Keep it stable; changing it without a key rotation makes saved secrets unreadable.
- `SECRET_KEY_VERSION` — currently `v1` for the configured encryption key.
- `CORS_ORIGIN` — exact deployed frontend origin.
- `JWT_EXPIRES_IN`, `JWT_COOKIE_MAX_AGE_MS`, `COOKIE_SAME_SITE`, and `TRUST_PROXY` — session and proxy settings used by the backend.

`PORT` is used for local development; the host may provide it in deployment. The optional frontend variable `VITE_API_BASE_URL` is a **public API URL**, never a credential. Set it in the frontend Vercel project only when the API has a separate origin. Leave it unset for local development, where Vite proxies `/api` to port 3000. Values prefixed with `VITE_` are included in browser code and must never contain secrets.

## Share-link smoke test

Keep PostgreSQL, the backend API, and frontend-independent API access running. From the project root:

```powershell
npm --prefix backend run test:share-links
```

This test creates a unique temporary account, checks password-free and password-protected links, file sharing, and revocation, then removes its temporary user.
