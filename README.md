# GZCLP Tracker

A progress tracker for the [GZCLP](https://thefitness.wiki/routines/gzclp/) lifting
program — workout logging, automatic stage/weight progression, analytics, muscle-group
analysis, and local data import/export. All data is stored in your browser's
`localStorage`; nothing is sent anywhere.

It's a **Progressive Web App (PWA)**: once opened over HTTPS it can be installed to your
phone's home screen and runs fullscreen and offline, like a native app.

## Tech

- [React](https://react.dev/) 18
- [Vite](https://vitejs.dev/) build tooling — every dependency is bundled, no CDN
- [Recharts](https://recharts.org/) for the charts

The production build is a standard static site: `index.html` plus hashed `assets/`
(JS, CSS, fonts) and the PWA files (`manifest.webmanifest`, `sw.js`, two icons). All
asset paths are relative (`base: "./"`), so it works at any URL, including a GitHub
Pages project subpath (`https://<you>.github.io/<repo>/`). `index.html` also carries a
tiny inline guard that shims a couple of APIs older mobile browsers may lack and shows
any startup error on screen instead of a blank page.

## Put it on GitHub Pages

There are two ways. **Option A is recommended** — push your code once and every future
change deploys automatically.

### Option A — Automatic deploy with GitHub Actions (recommended)

1. Create a new GitHub repository and push this whole project to it (the `main` branch).
2. In the repo, go to **Settings → Pages**, and under **Build and deployment → Source**
   choose **GitHub Actions**.
3. That's it. The included workflow (`.github/workflows/deploy.yml`) installs the
   dependencies, runs `npm run build`, and publishes the result. Watch progress under the
   **Actions** tab; when it finishes, your app is live at
   `https://<you>.github.io/<repo>/`.

Every time you push to `main` it rebuilds and redeploys. You can also trigger it manually
from the **Actions** tab (**Run workflow**).

### Option B — No build tools, just upload the prebuilt files

If you'd rather not use Actions, this repo ships a ready-made build in `docs/`.

1. In **Settings → Pages → Source**, choose **Deploy from a branch**, pick `main` and the
   **`/docs`** folder, then **Save**.
2. Open `https://<you>.github.io/<repo>/` after a minute.

(If you prefer the files at the repository root instead, copy everything inside `docs/`
to the root and select the `/ (root)` folder in step 1.)

## Install it on your phone

Once the site is live over HTTPS (GitHub Pages always is):

- **Android (Chrome / Edge):** open the site, then use the browser menu → **Install app**
  (or the install icon in the address bar). It launches fullscreen with the lotus icon.
- **iPhone / iPad (Safari):** open the site, tap **Share → Add to Home Screen**. It opens
  standalone, without the Safari toolbars.

Thanks to the service worker, the app also loads offline after the first visit.

## Run / build locally

Requires [Node.js](https://nodejs.org/) 18+.

```bash
npm install
npm run dev      # development server (prints a localhost URL)
npm run build    # production build → dist/
```

The build output in `dist/` is what gets deployed. The `docs/` folder is just a committed
copy of a build, kept for Option B above — if you change the source and want to refresh it,
rebuild and copy `dist/` over `docs/` (and keep `docs/.nojekyll`).

## Project structure

```
.
├── .github/workflows/deploy.yml   # builds + deploys to Pages (Option A)
├── index.html                     # dev entry (used by `npm run dev`)
├── package.json
├── vite.config.js
├── public/                        # PWA assets copied into the build as-is
│   ├── manifest.webmanifest
│   ├── sw.js
│   ├── icon-192.png
│   └── icon-512.png
├── docs/                          # prebuilt PWA for Option B (no build tools)
└── src
    ├── main.jsx                   # mounts the app + registers the service worker
    └── GZCLPTracker.jsx           # the app
```
