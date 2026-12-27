# Duely (working name)

A task, content-calendar and inspiration manager for freelance graphic designers who work for several brands.

## Run it on your computer

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). With no `.env` file the app runs in **demo mode**: any email logs in and data stays in that browser only.

## What it does

- **Import content calendars**: upload the .xlsx/.csv the social media manager sends (or paste cells from Google Sheets). It finds the header row even under title rows, guesses each column (date, topic, format, platform, on-design copy, caption, design notes, links, client), reads messy dates (Excel dates, 03/01, "Jan 6th", merged date cells), tags each row as single image / carousel / motion, and shows a preview to fix before importing. Unmatched columns go into design notes so nothing is lost. Tabs that look like brand guides are saved into the client's design guide. "Let AI match the columns" and "Let AI check formats" help with very messy sheets.
- **Task page** with tabs: Details (status pipeline, deadlines, checklist, reminders, file link), Copy & brief (on-design copy, caption, design notes, client brand notes), Inspiration (screenshots and links for that design), AI help.
- **AI help** per task: copy suggestions when the SMM sent none (slide by slide for carousels, scene by scene for motion), 4 captions for singles / 2 for carousels, visual direction, AI image prompts for Nano Banana / Midjourney / Ideogram / Firefly / ChatGPT / Kling based on the attached inspiration, and a layout mockup. In the live app, Gemini can also generate an image.
- **Inspiration board**: save screenshots and TikTok/IG/Pinterest links, tag by client, ask AI how to adapt one for a client, turn it into a task or attach it to one. On an installed phone app, links can be shared straight into it from TikTok/Instagram.
- **Today**: overdue / due today / at risk, weekly load vs capacity with overload warning, "Do these first", missing copy list, chase-the-SMM list with ready messages, today's plan to copy or WhatsApp, quotas.
- **Calendar** (month/week, delivery or post dates), **Tasks** (cards or a Notion-style table you can edit inline), **Clients** (tone, brief, lead days, quota, SMM, brand colours, fonts, design guide, links).
- **Reminders**: per-task reminders (3 days, 2 days, 1 day, morning of, midday). Export to the phone's calendar (.ics) so alarms ring even offline; in-app notifications while the app is open; "Add to Google Calendar" per task.
- **App tour** for new sign-ups (replay from Settings) and a getting-started checklist on Today that ticks itself off.
- **Reports**: per client, designs delivered, waiting for approval, in progress, not started and still to go, against the client's quota; on-time rate, revision rounds, designs delivered per week; a ready-to-send update for each SMM (copy or WhatsApp).
- **Works offline**: installable app (PWA) that caches itself, and Firestore keeps all data on the device and syncs when the network returns.

## Connecting Firebase (we'll do this together later)

1. Create a project at console.firebase.google.com.
2. Build → Authentication → Get started → enable **Email/Password**.
3. Build → Firestore Database → Create database (production mode).
4. Firestore → Rules → paste `firestore.rules` from this folder → Publish.
5. Project settings → Your apps → Web (`</>`) → copy the config values.
6. Copy `.env.example` to `.env` and paste the values in. Restart `npm run dev`.
7. Authentication → Settings → Authorized domains → add `YOURNAME.github.io`.
8. **AI (Gemini)**: AI Services → AI Logic → Get started → choose the **Gemini Developer API**. The workflow enforces App Check, so also create a reCAPTCHA Enterprise website key and put it in `VITE_RECAPTCHA_ENTERPRISE_KEY` (full walkthrough in the "Connecting Duely to Firebase" guide).
9. **Push reminders when the app is closed** (optional, later): needs the Blaze plan for a scheduled Cloud Function plus Cloud Messaging. Until then, use "Export deadlines to calendar".

Data is stored per user at `users/{uid}/clients`, `users/{uid}/tasks`, `users/{uid}/inspo`, `users/{uid}/images` (compressed screenshots, so no Firebase Storage or paid plan is needed) and `users/{uid}/meta/settings`. The rules only let a signed-in user read and write their own `users/{uid}` branch.

`storage.rules` is only needed if you later move images to Firebase Storage.

## Deploying to GitHub Pages

1. Push this folder to a GitHub repo (branch `main`).
2. Repo → Settings → Pages → Source: **GitHub Actions**.
3. Repo → Settings → Secrets and variables → Actions → add each `VITE_FIREBASE_...` value as a secret.
4. Every push to `main` builds and deploys automatically (`.github/workflows/deploy.yml`).

The Firebase web config is not secret (it's in every Firebase web app); the rules are what protect the data. The Gemini key is different and will live in a Cloud Function in step 3, never in this code.

## Changing the name

Edit `APP_NAME` in `src/lib/logic.js`, the `<title>` in `index.html`, and `public/manifest.webmanifest`.

## Project layout

```
src/lib/store.js       data layer (Firebase or demo/localStorage)
src/lib/logic.js       deadlines, risk flags, workload, quotas, sample data
src/lib/importer.js    spreadsheet reading, column guessing, date + format detection
src/lib/ai.js          Gemini (live) / Claude (preview) prompts
src/lib/files.js       image compression, downloads, calendar (.ics) reminders
src/components/        Today, Calendar, Tasks, Clients, Settings, Forms, Auth, ui
firestore.rules        security rules
```
