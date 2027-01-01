# SecretVault

SecretVault frontend is a React application built with Vite and Tailwind CSS. The existing page design and custom responsive styling are kept in `frontend/src/styles.css` and `frontend/src/typography.css`.

## Run locally (Windows PowerShell)

```powershell
Set-Location "C:\Users\mishr\OneDrive\Documents\ChatGPT\New project"
npm install --prefix frontend
npm run dev
```

Open `http://127.0.0.1:5173`.

Create a local Firebase settings file when you are ready to connect Firebase:

```powershell
Copy-Item frontend/.env.example frontend/.env.local
```

Then put your Firebase web app settings in `frontend/.env.local`. These browser configuration values are not Firebase Admin credentials. Never place service account keys or private server credentials in frontend environment variables.

## Firebase and public share links

The React app uses Firebase Authentication and Realtime Database through `frontend/src/lib/firebaseAdapter.js`. Add the Firebase web configuration values in `frontend/.env.local` for local use and in Vercel's Production environment for deployment. Never add `.env.local` to Git.

Share links use the current site origin locally. On Vercel, the app prefers `VITE_PUBLIC_APP_URL` when set; otherwise it uses Vercel's stable `VERCEL_PROJECT_PRODUCTION_URL`, so links created from a preview build point to the project's Production domain. Keep Vercel Deployment Protection from blocking public access to that Production domain. The `vercel.json` files route `/s/<token>` requests back to the React app so a recipient can open a shared link directly.

Realtime Database rules must allow authenticated owners to read and write only their own `/users/<uid>` records, allow public reads of individual `/shares/<token>` records, and restrict share writes to the authenticated owner. Do not make the whole database publicly readable or writable.

## Build

```powershell
npm run build
```
