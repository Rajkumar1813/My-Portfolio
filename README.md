# Rajkumar — Interactive Developer Portfolio

A responsive React portfolio with a cinematic code loader, CSS 3D/parallax portrait, project/skills content from Firestore, Firebase-authenticated admin area, Firebase Storage media uploads, and an Express contact API.

## Requirements

- Node.js 20+ (Node 22 LTS recommended)
- A Firebase project
- npm

## 1. Install and run

```bash
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

Open the local URL printed by Vite. The portfolio can be previewed without Firebase; the initial profile and skill labels are local display defaults. Dynamic CMS data and admin login require Firebase configuration.

## 2. Configure Firebase

1. Create a project at https://console.firebase.google.com/.
2. Add a Web App and copy its configuration into the `VITE_FIREBASE_*` values in `.env`.
3. Enable **Authentication → Sign-in method → Email/Password**.
4. Create your admin user in **Authentication → Users**.
5. Copy the admin user's UID. In **Firestore Database**, create a collection named `admins` and a document whose document ID is exactly that UID. Add `{ "active": true }`.
6. Publish the included `firestore.rules` and `storage.rules` from Firebase Console (or Firebase CLI).
7. Create Firestore and Storage if not already enabled.

The admin page is at `/admin`. It checks both Firebase Authentication and the `admins/{uid}` authorization document. Do not make the `admins` collection publicly readable or writable. Create/change admin records only from Firebase Console or a trusted server environment.

## 3. Run the Node contact API

The contact form sends submissions to the Express API. For the API to save messages, create a Firebase service account in **Project settings → Service accounts** and place its JSON as a single-line value in `FIREBASE_SERVICE_ACCOUNT_JSON` in `.env`. Keep this private; never prefix it with `VITE_`, commit it, or expose it in frontend code.

```bash
npm run server
```

The API runs on port `5050` by default. `VITE_API_URL` should point to that API. The API includes basic per-IP rate limiting and server-side validation. For production, configure a specific CORS origin, HTTPS, a persistent/shared rate limiter, and appropriate abuse protection.

## 4. Admin features

- Profile: name, role, intro, about text, portrait upload.
- Projects: create cards with title, description, image URL, technologies and live/GitHub URLs; toggle visibility and delete.
- Skills: add and remove skill labels.
- Theme: update primary, secondary and accent colors.

Portfolio content is read from Firestore collections `profile`, `siteSettings`, `projects`, and `skills`. The default theme is matte black `#0A0A0A`, white `#FFFFFF`, and light yellow `#F3E9A8`.

## 5. Build

```bash
npm run build
npm run preview
```

Deploy the Vite `dist/` folder to a static hosting provider. Deploy the Express `server/` separately as a Node service, and set the same environment variables in the hosting dashboard. Configure SPA fallback so `/admin` serves `index.html`.

## Important notes

- The portrait in `public/rajkumar-portrait.png` is the original uploaded photo. The 3D appearance is created in the browser using perspective transforms, spring-based mouse tilt, depth layers and orbit rings; the source photo itself is not AI-altered.
- Replace the example social links and `hello@rajkumar.dev` with your real URLs/address before publishing.
- Add only your real projects, experience and contact details. The projects area intentionally shows an empty state until you add actual work.
- Firestore and Storage rules are included as a starting point. Review and test them in Firebase Rules Playground before production.
