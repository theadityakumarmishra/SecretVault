# SecretVault — frontend

React and Vite frontend for the SecretVault temporary secret sharing project. The current screens use local demo state; connect them to the MERN API in the backend phase.

## Run locally

```bash
npm install
npm run dev
```

## Included screens

- Responsive landing page with product overview, how it works, security, use cases, FAQ and footer
- Create secret form for secure notes, passwords and file selection, with expiry, view limit and optional password controls
- Generated share link result modal
- Sender dashboard with secret status and revoke interaction
- Recipient reveal screen

## Backend integration notes

The form and dashboard currently simulate API behavior in browser state. The synopsis proposes unique links, server-side encryption, expiry and view checks, authorization, password hashing and content-free audit events. Those protections must be implemented and enforced by the backend; frontend controls alone do not provide security. The MERN backend can use Express and Node.js with MongoDB while keeping the React interface.
