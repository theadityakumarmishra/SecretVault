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

## Firebase integration point

The app currently has no backend. Authentication, password recovery, secret storage, file storage, and public share-link operations are intentionally left as integration points in `frontend/src/lib/firebaseAdapter.js`. Replace those placeholder methods with Firebase Authentication, Firestore, and Cloud Storage calls. Until then, the forms show a Firebase-not-connected message instead of pretending to save data.

## Build

```powershell
npm run build
```
