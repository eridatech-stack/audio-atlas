# The Audio Atlas v2 — Multi-User Tour Studio

A self-hosted audio tour guide studio for small teams. Multiple users, MySQL database, hosted visitor guides, script version history, collaborator access.

This is a **major upgrade** from v1. v1 ran entirely in the browser with localStorage. v2 is a real backend application — Node.js + Express + MySQL — that runs on your server.

---

## What changed from v1

| Capability | v1 | v2 |
|---|---|---|
| Storage | Browser localStorage / IndexedDB | MySQL database + disk files |
| Users | Single-user, no auth | Multi-user, email + password |
| Tours | One at a time | Multiple tours per user |
| Visitor guides | Build ZIP, upload manually | Hosted at `/g/<slug>` automatically |
| Script history | None | Every save is a version |
| Sharing | Export JSON files | Collaborator invites with view/edit access |
| API keys | In browser localStorage | Encrypted in MySQL |
| Auto-save | Manual | Every change saves within 2s |

The visitor template is unchanged — guides look and behave identically.

---

## What's included in this build

**Backend (working):**
- User signup / login / logout / sessions (cookie-based)
- Encrypted API key storage per user
- Full tour CRUD: list, create, edit, delete, duplicate
- Script versioning: every save creates a new version
- Photo and audio file storage (on disk, referenced from DB)
- AI proxy routes (Claude, URL fetch) — keyed to each user's keys
- ElevenLabs TTS proxy with usage logging
- Hosted visitor guides at `/g/<slug>` with view counters
- Collaborator API (add/remove by email)
- Usage logging table for all paid API calls

**Frontend (working):**
- Login / signup screen
- Tour list with create / open / duplicate / archive
- Tour editor with auto-save
- Stop editor with photo gallery (Wikipedia + upload, multiple per stop)
- Coordinates + Find coords (Nominatim)
- AI script generation with progress
- Voice picker with settings sliders
- Per-track audio synthesis + Play all
- Publish modal with QR code + view count
- Settings modal with key management + password change
- "Generate tour from description/URL" wizard

**Frontend (NOT yet built — server APIs exist but no UI):**
- Script version history viewer / restore UI
- Collaborator invite UI (API works — use it directly for now)
- Usage dashboard UI (API works — query `/api/usage`)
- Backup export (download all tours as one zip)
- ZIP export of visitor guide (only hosted publish works)

These can be added in subsequent iterations.

---

## Requirements

- Node.js 18 or later
- MySQL 5.7+ or MariaDB 10.3+
- About 200MB disk space for the app + audio/image storage

---

## Local setup

```bash
# 1. Clone or copy this folder
cd audio-atlas-v2

# 2. Install dependencies
npm install

# 3. Copy .env.example to .env and fill in values
cp .env.example .env
# Edit .env — at minimum:
#   - DB_PASSWORD: your MySQL root password
#   - SESSION_SECRET: openssl rand -base64 32
#   - KEY_ENCRYPTION_SECRET: openssl rand -base64 32

# 4. Create the database and tables
npm run init-db

# 5. Start the server
npm start

# 6. Open http://localhost:3001
# Sign up — the first account becomes the owner.
```

---

## Cloudways deployment

### Step 1: Create a Node.js application

In your Cloudways panel:
1. Add Application → choose **Node.js 18** (or latest)
2. Pick a name (this becomes your `YOUR_APP_NAME` in paths)
3. Wait for provisioning

### Step 2: Create a MySQL database

Cloudways MySQL is per-server, not per-app, so all apps on the same server share the MySQL instance.

1. Server Management → Master Credentials → note the MySQL credentials
2. Either use the existing `master_xxx` user, or create a dedicated database user via SSH:
   ```sql
   CREATE DATABASE audioatlas CHARACTER SET utf8mb4;
   CREATE USER 'atlas'@'localhost' IDENTIFIED BY 'strong-password-here';
   GRANT ALL PRIVILEGES ON audioatlas.* TO 'atlas'@'localhost';
   FLUSH PRIVILEGES;
   ```

### Step 3: Upload the project

Via SFTP or Git deployment in Cloudways. Files go to:
```
/home/master/applications/YOUR_APP_NAME/public_html/
```

### Step 4: Configure environment

SSH in, navigate to your app directory:
```bash
cd ~/applications/YOUR_APP_NAME/public_html
cp .env.example .env
nano .env  # fill in the values
```

Critical values:
- `PORT=3000` (Cloudways' default for Node apps; check your panel)
- `PUBLIC_URL=https://yourdomain.com`
- `DB_HOST=localhost`
- `DB_USER`, `DB_PASSWORD`, `DB_NAME` from step 2
- `SESSION_SECRET` and `KEY_ENCRYPTION_SECRET` — both 32+ random bytes
- `DATA_DIR=/home/master/applications/YOUR_APP_NAME/private_html/atlas-data`
  (using `private_html` keeps audio/image files outside the web root, served only via the auth-checked API)

### Step 5: Install + initialize

```bash
npm install --production
mkdir -p $DATA_DIR
npm run init-db
```

### Step 6: Configure Cloudways to run the app

In Cloudways panel: Application Settings → "Application Settings" → Application Type & Startup. Set the startup file to `server/server.js`. Cloudways manages the process via PM2 automatically.

Restart the application from the panel.

### Step 7: Enable SSL

Application Management → SSL Certificate → Let's Encrypt → add your domain → Install. Wait a minute, then test `https://yourdomain.com`.

### Step 8: Sign up

Visit your domain. The first account you create becomes the owner.

---

## Migrating data from v1

v1 stored everything in browser localStorage. There's no automatic migration. Manual path:

1. Open your v1 studio, click **Export tour** to download the tour JSON
2. Sign in to v2
3. Open the browser console and run:
   ```javascript
   const tourFile = /* paste v1 tour JSON contents */;
   const { id } = await fetch('/api/tours', {
     method: 'POST', credentials: 'include',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({ title: tourFile.tour.title, subtitle: tourFile.tour.subtitle, data: tourFile.tour })
   }).then(r => r.json());
   if (tourFile.tracks) {
     await fetch(`/api/tours/${id}/scripts`, {
       method: 'POST', credentials: 'include',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ tracks: tourFile.tracks, note: 'Migrated from v1' })
     });
   }
   console.log('Migrated as tour', id);
   ```
4. Open the tour from the tour list. You'll need to re-upload photos and re-generate audio (those weren't preserved in the export).

A proper migration importer is a future feature.

---

## Architecture

```
audio-atlas-v2/
├── package.json
├── .env                          # config (gitignored)
├── visitor-template.html         # HTML template for published guides
├── public/                       # the studio (served as static + SPA)
│   ├── index.html
│   ├── app.jsx                   # React app, loaded via Babel standalone
│   └── styles.css
└── server/
    ├── server.js                 # Express entry
    ├── db.js                     # MySQL pool
    ├── crypto-util.js            # AES-256-GCM for stored API keys
    ├── auth-middleware.js        # session validation
    ├── routes/
    │   ├── auth.js               # /api/auth/*
    │   ├── tours.js              # /api/tours/* (CRUD + scripts + collaborators)
    │   ├── files.js              # /api/files/* (audio + image upload/serve)
    │   ├── ai.js                 # /api/ai/* + /api/tts/* + /api/usage
    │   └── publish.js            # /api/publish/* + /g/:slug
    ├── scripts/
    │   └── init-db.js            # creates schema (idempotent)
    └── data/                     # configurable via DATA_DIR
        ├── audio/                # MP3 files
        └── images/               # JPG/PNG files
```

The studio still has no build step — Babel standalone transpiles the JSX in the browser. This means everything in `public/app.jsx` is browser-readable as source.

---

## Useful endpoints (for manual testing or future UI hooks)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | /api/auth/signup | — | Create account |
| POST | /api/auth/login | — | Login |
| POST | /api/auth/logout | session | Logout |
| GET | /api/auth/me | session | Current user info |
| PATCH | /api/auth/me | session | Update keys, voice prefs, name |
| GET | /api/tours | session | List tours (owned + shared) |
| POST | /api/tours | session | Create tour |
| GET | /api/tours/:id | session | Load full tour |
| PUT | /api/tours/:id | session, edit | Update tour |
| DELETE | /api/tours/:id | owner | Archive tour |
| POST | /api/tours/:id/duplicate | session | Clone a tour |
| GET | /api/tours/:id/scripts | session | List script versions |
| POST | /api/tours/:id/scripts | session, edit | Save new script version |
| POST | /api/tours/:id/scripts/:v/restore | session, edit | Make a past version current |
| GET | /api/tours/:id/collaborators | session | List collaborators |
| POST | /api/tours/:id/collaborators | owner | Add collaborator by email |
| POST | /api/files/photo/:tourId/:stopId | session, edit | Upload photo (multipart) |
| POST | /api/files/photo-from-url/:tourId/:stopId | session, edit | Upload Wikipedia photo (base64) |
| GET | /api/files/photo/:id | optional | Serve photo (public if guide published) |
| GET | /api/files/audio/:tourId/:trackId | optional | Serve audio (public if guide published) |
| POST | /api/ai/claude | session | Claude proxy (uses user's key) |
| POST | /api/ai/fetch-url | session | URL fetch proxy |
| GET | /api/tts/voices | session | ElevenLabs voice list |
| GET | /api/tts/user-info | session | ElevenLabs subscription info |
| POST | /api/tts/synth/:tourId | session, edit | Synthesize one track |
| GET | /api/usage | session | Usage stats for current user |
| POST | /api/publish/:tourId | owner | Publish (returns slug + URL) |
| POST | /api/publish/:tourId/unpublish | owner | Take guide offline |
| GET | /api/publish/:tourId | session | Publish status + view count |
| GET | /g/:slug | public | Visitor-facing guide HTML |
| GET | /g/:slug/tour.json | public | Manifest JSON |

---

## Security notes

- Passwords are hashed with bcrypt (12 rounds).
- API keys (ElevenLabs, Anthropic) are encrypted at rest with AES-256-GCM. The encryption key is derived from `KEY_ENCRYPTION_SECRET` in `.env`. **Never change this secret without first re-encrypting all stored keys, or you'll lose them.**
- Session tokens are HttpOnly cookies with `SameSite=Lax`. Tokens are 256 bits of random entropy.
- When `PUBLIC_URL` starts with `https://`, cookies are sent only over HTTPS.
- The `/api/ai/fetch-url` endpoint will fetch any URL given to it. It's locked behind authentication, but be aware this is a server-side request feature. Don't expose this server to untrusted users.
- File uploads are capped at 10MB per photo and validated only by MIME — a determined attacker could upload non-image files. For a 3-user team you trust, this is fine; for public signup you'd want to add image-content validation.

---

## Known limitations & TODOs

1. **Script history UI** — backend works, frontend doesn't yet show the version list / restore button.
2. **Collaborator invite UI** — backend works, need a "Manage collaborators" panel.
3. **Usage dashboard UI** — `/api/usage` returns data, no panel yet.
4. **Backup export** — no "download my entire account" button yet.
5. **ZIP export of guides** — only hosted publish works. The v1 ZIP export isn't ported.
6. **Auto-save is best-effort** — uses a debounced PUT after 1.5s of no edits. No conflict resolution if two collaborators edit simultaneously.
7. **No password reset** — if you forget your password and you're the only user, you'll need to reset via MySQL (delete the user, re-signup).
8. **Sample tour** — not bundled. The v1 sample (Debed Canyon) can be imported via the migration steps above.

These are tractable additions. I'd recommend running the system as-is for a few days to make sure the foundation behaves before piling on features.

---

## Troubleshooting

**"Cannot connect to MySQL"** — check `.env` credentials. Verify `mysql -u <user> -p` works from the same shell.

**"bcrypt install failed"** — `npm install` needs `python` and `make` on the build host. On Cloudways this works out of the box. On a minimal container, install build tools first.

**"Sessions don't persist"** — your browser is blocking the cookie, or `PUBLIC_URL` is `https://` but you're testing over HTTP (cookie won't be set in that case).

**"PUT /api/tours/:id returns 403"** — you're not the owner and not an editor collaborator on this tour.

**"Photos don't show in published guide"** — check the photo file exists in `DATA_DIR/images/`. If it does, the auth check in `canViewTour` may be misbehaving — make sure `published_guides.is_public = TRUE` for the tour.

**"Visitor guide returns 404"** — the slug doesn't match any `published_guides` row, or `is_public` is false. Republish from the studio.

---

## License

Use it however you want. The audio and content you generate is yours.
#   a u d i o - a t l a s  
 