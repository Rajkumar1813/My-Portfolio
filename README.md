# Rajkumar — Interactive Developer Portfolio

A React 18 + Vite + Three.js (`@react-three/fiber` / `@react-three/drei`) + Framer Motion + Firebase portfolio with an authenticated Admin CMS (`/admin`) and an Express contact API (`/server`).

## Requirements

- Node.js 20+ (Node 22 LTS recommended)
- A Firebase project (Auth, Firestore, Storage)
- npm

## 1. Install and run

```bash
npm install
cp .env.example .env   # On Windows PowerShell: Copy-Item .env.example .env
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

## 2. Configure Firebase & ImageKit.io

1. Create a project at https://console.firebase.google.com/.
2. Add a Web App and copy its configuration into the `VITE_FIREBASE_*` values in `.env`.
3. Enable **Authentication → Sign-in method → Email/Password**.
4. Create your admin user in **Authentication → Users** and copy their **User UID**.
5. In **Firestore Database**, create a collection named `admins` and a document whose **Document ID** is that exact UID, with `{ "active": true }`.
6. Deploy or publish `firestore.rules` (via Firebase Console or `firebase deploy --only firestore:rules`).
7. Create a free account at https://imagekit.io/ and open **Developer Options → API Keys**. Copy:
   - `VITE_IMAGEKIT_URL_ENDPOINT` (e.g. `https://ik.imagekit.io/<your_id>`)
   - `VITE_IMAGEKIT_PUBLIC_KEY` (starts with `public_...`)
   - `IMAGEKIT_PRIVATE_KEY` (starts with `private_...` — backend only, never prefix with `VITE_`)

Never make the `admins` collection writable from clients. Create or update `admins/{uid}` documents only in Firebase Console or via the Firebase Admin SDK.

## 3. Run the Node backend API (ImageKit upload auth + Contact API)

The Express server in `server/index.js` signs authenticated ImageKit.io uploads (`GET /api/imagekit/auth`) and optionally saves contact form submissions (`POST /api/contact`).

1. Set `VITE_API_URL=http://localhost:5050` and `CORS_ORIGIN=http://localhost:5173` in `.env`.
2. Add your `IMAGEKIT_PRIVATE_KEY`, `VITE_IMAGEKIT_PUBLIC_KEY`, and `VITE_IMAGEKIT_URL_ENDPOINT` to `.env`.
3. *(Optional for contact API)* Place your Firebase Service Account single-line JSON in `FIREBASE_SERVICE_ACCOUNT_JSON`. If omitted, the contact form automatically falls back to validated direct Firestore writes (`contactSubmissions`) enabled by `firestore.rules`.
4. Start the API:

```bash
npm run server
```

The API runs on port `5050` by default, enables `trust proxy` (`1`), validates email format and input lengths, strips unsafe characters, and applies a memory-bounded per-IP rate limiter (5 requests per 10 minutes).

If you deploy only the static frontend without running `server/`, either host `server/` on a Node platform (Render, Railway, Fly.io, Cloud Run) and point `VITE_API_URL` to it, or replace the endpoint with a Firebase Cloud Function / serverless function. When the API is unreachable or unconfigured, the contact form displays a clear fallback message.

## 4. Admin CMS (`/admin`)

All public content is shared via `src/hooks/useSiteContent.js` and stored under fixed document IDs (`profile/main`, `siteSettings/theme`, `siteSettings/content`) plus collections (`projects`, `skills`, `experience`, `services`, `contactSubmissions`).

- **Hero, About, Contact & Socials, Footer & SEO:** Edit every visible label, heading, placeholder, email, social URL (`GitHub`, `LinkedIn`, `Instagram`, `X`), loader caption, and SEO metadata.
- **Projects:** Create, edit, reorder (Up/Down or drag-and-drop), toggle visibility, upload cover images with progress, and configure empty-state behavior.
- **Skills, Experience & Services:** Full CRUD and reordering. Sections with no items hide automatically on the public site.
- **Theme:** Customize `--ink` (`#0A0A0A`), `--paper` (`#FFFFFF`), and `--accent` (`#F3E9A8`) across the portfolio, loader, and admin dashboard.
- **Messages:** Read `contactSubmissions`, toggle read/unread status, and delete entries with confirmation.
- **Live Preview:** Toggle an inline live preview pane or open the updated live site directly after saving.

## 5. Build & Deploy

```bash
npm run build
npm run preview
```

Deploy `dist/` to a static host with SPA fallback so `/admin` serves `index.html`. Deploy `server/` separately with `PORT`, `CORS_ORIGIN`, and `FIREBASE_SERVICE_ACCOUNT_JSON` set in your hosting environment.
