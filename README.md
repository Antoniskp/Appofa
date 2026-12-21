# appofasi

**Greek civic-engagement platform** — connecting citizens with their communities through articles, polls, suggestions, dream-team formations, person profiles, and manifests.

> Live at [appofasi.gr](https://appofasi.gr)

![Node.js](https://img.shields.io/badge/node-%3E%3D24.0.0-brightgreen) ![License](https://img.shields.io/badge/license-All%20Rights%20Reserved-red)

appofasi empowers Greek communities by giving residents a single place to:

- 📰 **Read & publish** local news and articles
- 🗳️ **Vote on polls** scoped to their municipality, prefecture, or country
- 💡 **Submit suggestions** and upvote solutions for real local problems
- 👥 **Build dream teams** — nominate and vote for ideal leadership roles per location
- 🏛️ **Explore person profiles** — public figures, candidates, and community leaders
- 📋 **Publish manifests** — structured civic commitments tied to locations

Content and voting rights are tied to a hierarchical location system (International → Country → Prefecture → Municipality), so every interaction stays relevant to the right community.

---

## Features

### Auth & Security
- JWT role-based access control (Admin / Moderator / Editor / Viewer)
- GitHub OAuth and Google OAuth social login
- bcrypt password hashing, helmet headers, rate limiting

### Content Management
- Article CRUD with moderation workflow (Personal / Articles / News / Video types)
- Article categories with dependent dropdowns
- Video embeds — paste a YouTube or TikTok URL for auto-filled title and embed
- Fast video post at `/videos/new` — paste a URL and publish in seconds

### Community Features
- Polls & statistics with Chart.js visualizations and auditable JSON export
- Suggestions & Solutions — post ideas/problems for locations, propose solutions, upvote/downvote
- User-to-user messaging system
- Hierarchical location system (International → Country → Prefecture → Municipality)

### Developer Experience
- Next.js 16 App Router + React 19
- Tailwind CSS styling
- Sequelize ORM with migrations
- Jest + Supertest test suite (in-memory SQLite)
- Docker + docker-compose support
- ESLint static analysis

### SEO & Analytics
- Dynamic `sitemap.xml` and `robots.txt`
- Canonical URLs, OpenGraph / Twitter meta tags, JSON-LD structured data
- Google Analytics GA4 integration
- Static categories page (`/categories`)

---

## Architecture

```mermaid
flowchart TB
    User["Citizen / Visitor"] --> Frontend["Next.js Frontend (App Router)\nPort 3001"]
    Admin["Admin / Moderator"] --> Frontend

    Frontend --> Auth["Auth Layer\nJWT + OAuth (GitHub/Google)"]
    Frontend --> Features["Feature Modules"]
    Frontend --> API["Express API\nPort 3000"]

    subgraph FeatureArea["What users can do"]
        Features --> Articles["Articles & News\nRead / Publish / Moderate"]
        Features --> Polls["Polls\nVote + Results + Export"]
        Features --> Suggestions["Suggestions\nProblems + Solutions + Voting"]
        Features --> DreamTeam["Dream Team\nNominations + Formation Voting"]
        Features --> Profiles["Profiles & Manifests\nPeople + Civic Commitments"]
        Features --> Messages["Messaging & Notifications"]
    end

    API --> Controllers["Controllers + Services"]
    Controllers --> ORM["Sequelize ORM"]
    ORM --> DB["PostgreSQL Database"]
    API --> Security["Security Middleware\nHelmet + Rate Limiting + Role Checks"]

    API --> Integrations["Integrations"]
    Integrations --> Analytics["Google Analytics (GA4)"]
    Integrations --> Geo["Geo / Location Access Rules"]
```

- **Auth layer** — JWT tokens + GitHub/Google OAuth (Passport.js)
- **ORM** — Sequelize with versioned migrations
- **Styling** — Tailwind CSS utility-first

---

## Quick Start

### Prerequisites
- Node.js 24+
- PostgreSQL 12+
- npm 10+

### Local Development

```bash
git clone https://github.com/Antoniskp/Appofa.git
cd Appofa
npm install
cp .env.example .env          # then edit with your DB credentials and JWT secret
npm run migrate               # apply all pending database migrations
npm run dev                   # start API on port 3000
```

In a second terminal:

```bash
npm run frontend              # start Next.js frontend on port 3001
```

Optional seed data (see [doc/PROJECT_SUMMARY.md](doc/PROJECT_SUMMARY.md) for sample accounts):

```bash
npm run seed
```

> **OAuth setup** — see [doc/OAUTH.md](doc/OAUTH.md) for GitHub and Google OAuth configuration.  
> **Analytics setup** — see [doc/GOOGLE_ANALYTICS.md](doc/GOOGLE_ANALYTICS.md) for GA4 configuration.  
> **SEO configuration** — see [doc/SEO.md](doc/SEO.md) for `SITE_URL`, sitemap, and JSON-LD details.  
> **Push notifications** — see the [PWA Push Notifications](#pwa-push-notifications-web-push--ios) section below for VAPID key setup.

### Password reset SMTP setup (local/dev/prod)

Password reset email uses Nodemailer + your SMTP provider via environment variables.

```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-username
SMTP_PASS=your-smtp-password
SMTP_FROM="appofasi <no-reply@appofasi.gr>"
PASSWORD_RESET_TOKEN_TTL_MINUTES=60
FRONTEND_URL=http://localhost:3001
```

- Use **port 587 + `SMTP_SECURE=false`** for STARTTLS
- Use **port 465 + `SMTP_SECURE=true`** for implicit TLS
- `SMTP_FROM` should match your authenticated SMTP domain
- In production, set `FRONTEND_URL` to your public HTTPS frontend URL so reset links are valid
- Ensure your server/deployment allows outbound SMTP traffic to your provider

### Appofasistis worker integration (MVP)

The admin debug page `/admin/worker-status` uses backend-only env variables to call the worker:

```env
WORKER_BASE_URL=http://localhost:4000
WORKER_TOKEN=<shared-worker-secret>
```

- `WORKER_BASE_URL` is used for worker `GET /health` and `POST /internal/snapshots`
- `WORKER_TOKEN` is sent only server-side as `x-worker-token` for snapshot calls
- Never expose `WORKER_TOKEN` in frontend (`NEXT_PUBLIC_*`) variables

### Legal Library

The footer links to `/laws` when LawDB is online and the signed-in account has a verified email. Appofa checks the live session on each request for the reader, its assets, and its data.

Appofasistis serves LawDB through its existing outbound worker connection. The footer checks the reader and its graph. A healthy general-purpose worker can still show the library as offline.

1. Use an updated Appofasistis checkout and set `LAW_LIBRARY_SHARE=true` in its `.env`. Start Appofasistis in connected worker mode with a database-issued worker token.
2. In Appofa's **Worker Status** admin page, turn on **Allow reader access** for that token. Grant this only to the Appofasistis worker you trust to supply the library's pages and scripts.

Use a collection whose documents and source files are intended for sharing. Appofa uses source-only search, which keeps desktop notes, summaries, and tags private.

Existing installations can still set `LAW_LIBRARY_BASE_URL` to a trusted loopback HTTP origin to use a direct connection. For an older Appofasistis version, `LAW_LIBRARY_LEGACY_SHARED_COLLECTION=true` permits a dedicated collection containing only shareable data.

Appofa exposes the existing reader in read-only mode, including search, citations, Gazette browsing, and saved PDFs. Imports, writes, backups, and worker diagnostics stay on the private Appofasistis instance.

### Worker token management (admin API)

appofasi now supports database-backed worker API tokens (hashed at rest) managed by admins:

- `POST /api/admin/worker-tokens` → create token (returns plaintext token **once**)
- `GET /api/admin/worker-tokens` → list metadata only (`id`, `name`, `created_at`, `last_used_at`, `revoked_at`, `created_by`)
- `POST /api/admin/worker-tokens/:id/revoke` → revoke token (`revoked_at`)

All three endpoints require admin auth. `POST` endpoints also require CSRF headers/cookie.

### Worker token migration guide (env → DB)

1. Keep existing `WORKER_TOKEN` configured during rollout (backward compatibility fallback remains active).
2. Create a DB token via `POST /api/admin/worker-tokens` and securely store the returned plaintext token.
3. Update worker deployments to send the new token in `x-worker-token`.
4. Verify usage via `GET /api/admin/worker-tokens` (`last_used_at` should update).
5. Revoke old DB tokens with `/api/admin/worker-tokens/:id/revoke`.
6. Remove `WORKER_TOKEN` env fallback once all workers are migrated.

The worker auth middleware validates token format, rejects revoked tokens, checks DB hashes first, and falls back to `WORKER_TOKEN` only for transition compatibility.

### PWA Push Notifications (Web Push / iOS)

Push notifications use the [Web Push protocol](https://web.dev/push-notifications-overview/) with VAPID keys.  
On iOS the app **must** be installed to the Home Screen (Add to Home Screen) — push does not work from a Safari tab.

**1. Generate a VAPID key pair** (run once on any machine):

```bash
npx web-push generate-vapid-keys
```

**2. Add to both your frontend and backend `.env`:**

```env
# Frontend — exposed to the browser (safe to share, public key only)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<your-public-key>

# Backend — never exposed to clients
VAPID_PRIVATE_KEY=<your-private-key>
VAPID_MAILTO=mailto:admin@appofasi.gr
```

> ⚠️ Never put `VAPID_PRIVATE_KEY` in a `NEXT_PUBLIC_*` variable.

**3. Rebuild & restart** the frontend after adding the env var so Next.js bakes it in:

```bash
npm run frontend:build
npm run frontend:start   # or redeploy
```

**4. Local verification steps (iOS PWA flow):**

1. Open the site in Safari on iOS.
2. **Share → Add to Home Screen**.
3. Launch the app from the Home Screen icon.
4. Navigate to `/notifications` → expand **Ρυθμίσεις ειδοποιήσεων**.
5. Tap **Ενεργοποίηση ειδοποιήσεων** and grant permission.
6. Confirm a subscription row is created in your backend (`POST /api/push/subscribe`).
7. Send a test push to verify end-to-end delivery.

**Common pitfalls:**
- Testing from a regular Safari tab instead of the installed Home Screen PWA.
- Frontend built without the env var (the button shows a configuration error message).
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` missing or mistyped — the button will show a clear error.

---

### Docker

```bash
docker-compose up -d          # starts PostgreSQL (port 5432) + API (port 3000)
```

Then start the frontend separately:

```bash
npm run frontend
```

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | API server — development mode with auto-reload |
| `npm start` | API server — production mode |
| `npm run frontend` | Next.js dev server (port 3001) |
| `npm run frontend:build` | Next.js production build |
| `npm run frontend:start` | Next.js production server |
| `npm test` | Jest test suite with coverage |
| `npm run lint` | ESLint static analysis |
| `npm run seed` | Seed database with sample data |
| `npm run seed:locations` | Seed location hierarchy |
| `npm run seed:europe` | Add Europe, 50 countries and six Cyprus districts, preserving existing names and map settings |
| `npm run migrate` | Run all pending migrations |
| `npm run migrate:up` | Apply next pending migration |
| `npm run migrate:down` | Rollback last migration |
| `npm run migrate:status` | Show migration status |
| `npm run migrate:article-types` | Migrate existing articles to new type field |

---

## Documentation

See [doc/INDEX.md](doc/INDEX.md) for the full documentation index.

### Core Documentation
- [Project Summary](doc/PROJECT_SUMMARY.md) — Holistic project overview
- [Architecture](doc/ARCHITECTURE.md) — System architecture and middleware
- [Security](doc/SECURITY.md) — Security best practices and considerations
- [Contributing](CONTRIBUTING.md) — How to contribute to the project

### Features
- [Poll & Statistics System](doc/POLL_FEATURE.md) — Complete poll system with voting, results, and Chart.js visualizations
- [Poll Audit Export](doc/POLL_EXPORT_AUDIT.md) — Privacy-preserving poll data export
- [Suggestions & Solutions](doc/SUGGESTIONS_FEATURE.md) — Idea/problem submission with upvote/downvote voting
- [Video Embeds](doc/VIDEO_EMBEDS.md) — Embed YouTube/TikTok videos in articles via URL paste
- [Fast Video Post](doc/FAST_VIDEO_POST.md) — One-paste video posting at `/videos/new`
- [Locations Model](doc/LOCATION_MODEL.md) — Hierarchical locations system
- [Location Sections](doc/LOCATION_SECTIONS.md) — Location section types, JSON shapes, and moderator management
- [OAuth Integration](doc/OAUTH.md) — GitHub and Google OAuth setup and usage
- [Google Analytics](doc/GOOGLE_ANALYTICS.md) — Analytics integration guide
- [Categories](doc/CATEGORIES.md) — Static categories page, JSON schema, and contribution guide
- [Message System](doc/MESSAGE_SYSTEM_IMPLEMENTATION.md) — User messaging feature
- [SEO](doc/SEO.md) — SEO configuration: sitemap, robots.txt, OpenGraph, and JSON-LD structured data

### Deployment & Operations
- [Deployment](DEPLOYMENT.md) — Pointer to VPS_SETUP.md (Nginx config, deployment process, port layout)
- [VPS Setup Guide](doc/VPS_SETUP.md) — Complete VPS deployment guide (Ubuntu/Debian)
- [Deployment Guide](doc/DEPLOYMENT_GUIDE.md) — Local, Docker, and cloud platform deployments
- [Upgrade Guide](doc/UPGRADE_GUIDE.md) — Migration and upgrade instructions
- [Migration Guide](doc/MIGRATION_GUIDE.md) — Google OAuth migration guide
- [Migrations](doc/MIGRATIONS.md) — Database migration reference
- [Node Upgrade Guide](doc/NODE_UPGRADE_VPS.md) — Node.js upgrade instructions for VPS
- [Troubleshooting](doc/TROUBLESHOOTING.md) — Common issues and solutions

### Development & Testing
- [API Testing Examples](doc/API_TESTING.md) — API usage and testing with curl
- [Poll Testing](doc/POLL_TESTING.md) — Poll system testing checklist
- [Message System Testing](doc/MESSAGE_SYSTEM_TESTING.md) — Message system testing guide
- [Article Types Testing](doc/ARTICLE_TYPES_TESTING.md) — Article type system testing
- [Dependency Updates](doc/DEPENDENCY_UPDATES.md) — Dependency management and security audits
- [Copilot Agents](doc/COPILOT_AGENTS.md) — AI agent configuration
- [Postman Collection](doc/postman_collection.json) — API testing collection

---

## Categories

The `/categories` page lists all platform content categories (Articles, News, Polls), rendered statically from [`config/articleCategories.json`](config/articleCategories.json). See [doc/CATEGORIES.md](doc/CATEGORIES.md) for the JSON schema and contribution guide.

**Suggest a new category** — open a pre-filled GitHub Issue:  
[https://github.com/Antoniskp/Appofa/issues/new?labels=category-suggestion](https://github.com/Antoniskp/Appofa/issues/new?labels=category-suggestion)

---

## Dependency Management

See [doc/DEPENDENCY_UPDATES.md](doc/DEPENDENCY_UPDATES.md) for guidance on updating dependencies, running security audits (`npm audit`), and the history of significant dependency upgrades.

---

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines, branching strategy, code style, and the PR process.

---

## License

Copyright (c) 2026 Antoniskp. All Rights Reserved.

This repository is made publicly available for transparency, audit, and contributions only. See the [LICENSE](LICENSE) file for details.

**Note**: No license is granted to use, copy, modify, merge, publish, distribute, sublicense, or sell copies of this software without explicit permission.

## Author
Antoniskp
