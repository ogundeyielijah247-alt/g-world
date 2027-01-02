# G WORLD — Learning Workspace + Live Registration

G WORLD keeps the approved entrance and registration flow. Registration goes
through the G WORLD API and D1 database, and members now authenticate with a
real password + server-side session before any private data is returned.

## Flow

1. G WORLD logo entrance
2. Registration form (name, phone, email, password)
3. Server-side validation + PBKDF2 password hashing
4. Permanent G WORLD ID generation (crypto-random)
5. Member record saved in D1 (atomically, with profile + audit rows)
6. Digital member card with a real verification QR
7. Enter G WORLD, with the learning workspace one click from the home page

Returning members sign in with **email or registered phone number + password**. Email is optional during registration; members who leave it blank can return using their phone number. Nigerian local and +234 phone formats are supported. The login API accepts `{ identifier, password }` and remains compatible with `{ email, password }`.

## 2027 learning workspace

The learning curriculum is now the 2027 professional pathway set migrated from
the supplied *Course-Based Mentor Directory* file. The three-faculty catalogue and
the standalone Excel/Python/AI course screens it replaced are retired; the home
page and account flow remain, while JAMB and information pages display published
records maintained through the admin console.

Twenty-two pathways (A–U) run from Data Analytics and Financial Analysis to
Cybersecurity, Cloud, No-Code Automation and Blockchain, carrying 254 modules,
eight lesson blueprints per pathway and lesson-level knowledge checks. Beside them
the workspace holds:

| Section | Content |
| --- | --- |
| Learning paths | Pathway curriculum, module pages, eight lessons each, mastery checks |
| Video classroom | 22 provider course libraries tied to the written modules, plus capstones |
| Mentor directory | 68 identified practitioners grouped by pathway, public channels only |
| G World community | Community hub: verified practitioners, the support desk, weekly accountability, study-group rules and the pathway circles (the quiz centre now opens from My progress) |
| Practical laboratory | 8 portfolio projects with staged guides and downloadable starter data |
| AI toolkit | 8 tools, each with an eight-lesson practical course and assessment |
| Knowledge library | 42 curated external resources with usage guides |
| Career office | Three employment pathways, practical lessons and weekly routines |
| 2027 roadmap | Month-by-month positioning plan |
| My progress | Per-pathway progress, weekly hours, certificates |

The learning-path sidebar covers the workspace, professional growth and a help/account
group (academic resources, project writer, course access and payment, support). JAMB
preparation lives on the home page only: it is deliberately absent from the workspace
sidebar, and the home page keeps its JAMB hero, cards and footer link exactly as they
were.

Content modules live in `src/academy/` (`pathways.js`, `mentors.js`, `media.js`,
`practice.js`, `career.js`, `datasets.js`). Rendering is in `academy/views.js`,
routing, shell and interaction handling in `academy/workspace.js`, and the shared
learning record in `academy/context.js`. Styling is `src/workspace.css`, expressed
with the G WORLD colour tokens so both themes keep working.

Branding stays G WORLD: workshop copy, certificates and navigation use the G WORLD
name and palette rather than the source file's "The Academy" identity.

### Learning record API

Progress is stored against the signed-in member, so it follows them between
devices. One JSON document per member plus a permanent certificate register:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/learning/state` | The member's learning record (module completion, quiz best, saved answers, laboratory notes, career notes) |
| `PUT /api/learning/state` | Save the bounded record (200 kB limit, keys and types normalised server-side) |
| `GET /api/learning/certificates` | Certificates issued to the member |
| `POST /api/learning/certificate` | Currently returns `503`; issuance is paused until completion can be verified independently by the service |

Tables `learner_records` and `learner_certificates` are added by
`schema/migrations/003_learning_workspace.sql` (also appended to `schema/schema.sql`
and covered by `/api/ready`). The browser keeps a local mirror so a dropped
connection never loses the answer a learner just wrote; the API remains the source
of truth and the mirror is replaced on load. The learning record requires a signed-in
session but is not payment-gated. Certificate records are read only from the server
register; browser progress or local storage cannot create or display an issued record.

## Architecture

- Frontend: Vite vanilla-JS SPA (`src/`)
- API + static assets: Cloudflare Worker (root `wrangler.toml` serves `dist/`
  and runs the worker first on `/api/*` and `/verify/*` — single origin)
- Database: Cloudflare D1
- Videos later: embedded from YouTube rather than stored on G WORLD

An API-only Worker config also lives in `worker/wrangler.toml` if you prefer
deploying the API separately (set `ALLOWED_ORIGINS` to the frontend origin).

## 1. Database

The D1 database id is already configured in both `wrangler.toml` files.

For a **fresh** database:

```bash
npx wrangler d1 execute g-world --remote --file=schema/schema.sql
```

For an **existing** database, apply every migration not yet applied, in numeric order:

```bash
npx wrangler d1 execute DB --remote --file=schema/migrations/001_auth_billing.sql
npx wrangler d1 execute DB --remote --file=schema/migrations/002_settings.sql
npx wrangler d1 execute DB --remote --file=schema/migrations/003_learning_workspace.sql
npx wrangler d1 execute DB --remote --file=schema/migrations/004_admin_console.sql
npx wrangler d1 execute DB --remote --file=schema/migrations/005_payment_idempotency.sql
```

Do not repeat `001_auth_billing.sql` or `005_payment_idempotency.sql` after their
`ALTER TABLE` statements have been applied. Migrations `002`–`004` use
`IF NOT EXISTS` and may be safely rerun.

Use the binding name `DB`, not the account's database name. Wrangler resolves the
binding from `wrangler.toml` to `database_id`, so the command works even though
the dashboard entry is named `g-wold` (missing the `r`) while the config declares
`database_name = "g-world"`. The deploy path is unaffected — bindings are applied
by ID — but ad-hoc `d1 execute g-world ...` commands fail with "database not
found" because they resolve by name.

Migration `003_learning_workspace.sql` is idempotent (`CREATE TABLE IF NOT EXISTS`,
`CREATE INDEX IF NOT EXISTS`), so it is safe to re-run. `001_auth_billing.sql` is
not: it uses `ALTER TABLE ... ADD COLUMN` and only applies once per database.

## 2. Deploy the API

```bash
npm run build   # produces dist/ (served by the Worker as static assets)
npx wrangler deploy
```

## 3. Local development

```bash
npm install
cp .env.example .env   # leave API/verification bases blank for the local proxy
npm run dev:full      # initialise local D1, start frontend + API together
```

Local/preview accounts are separate from production D1 accounts. The Vite server
proxies `/api` and `/verify` to the local Worker, so a remote preview browser never
calls its own localhost. Run both servers for working registration and login.
No remote database migration or production deployment is performed by these commands.

`npm run dev` and `npm run dev:full` start the same supervised stack.
The launcher checks for occupied ports and waits for account-service readiness.
It stops both services if either exits, instead of silently leaving a
frontend that cannot log in. For separate terminals, use `npm run db:local`,
`npm run dev:api` and `npm run dev:frontend` (frontend only). If `/api/health` returns
500/502 through port 5173, first check whether the Worker on 8787 is running.
A new local database has no production accounts: create a preview-only account
or use the published site for a production account. Never copy production
passwords or database contents into test fixtures.

Environment variables (frontend):

- `VITE_API_BASE_URL` — API base URL (no trailing slash)
- `VITE_VERIFY_BASE_URL` — optional; base URL baked into the member-card QR.
  Defaults to `VITE_API_BASE_URL`. When using the single-origin Worker deploy,
  leave both pointing at the Worker URL.

Worker variables (in `wrangler.toml` / secrets):

- `ALLOWED_ORIGINS` — **comma-separated allowlist** of browser origins allowed
  to call the API. CORS never reflects arbitrary origins. Set this to the exact
  G WORLD frontend origin(s) before public launch.
- `PAYMENT_AMOUNT` — server-authoritative payment amount (default 3000).
- `ADMIN_ACCESS_CODE` — optional bootstrap admin code (set as a **secret**, not
  in git): `npx wrangler secret put ADMIN_ACCESS_CODE`. Prefer real
  `admin_users` rows for production (below).
- `ENVIRONMENT` — set to `production` on the production deploy.

## 4. Administrator access

Admin API routes require an **admin session**, obtained via
`POST /api/admin/verify` with the member's account email + administrator code.

- Preferred: create an `admin_users` row with a PBKDF2 hash of the admin code.
  Generate the hash/salt with Node:

  ```js
  // scripts/hash-code.mjs — prints salt + hash for a given code
  ```

  or set a bootstrap secret instead:

  ```bash
  npx wrangler secret put ADMIN_ACCESS_CODE
  ```

- Payment approval and the support inbox are enforced **server-side**; the
  admin screens in the SPA are only presentation.
- The Control Room also provides API-backed member and certificate registers,
  operational D1 counts, expired-session cleanup, and managed content editing.
  Published JAMB and information records appear on their public pages; the
  source-managed 2027 pathway curriculum is not editable through this console.
- Payments remain manual and account-wide: an administrator approves or rejects
  submissions, and an approved payment unlocks learning access for that member.
  Submission retries reuse an idempotency key to avoid duplicate pending rows.

## 5. Security notes

- Passwords: PBKDF2-SHA256, 100,000 iterations, per-user 128-bit salt.
- Sessions: random 256-bit tokens, stored hashed in the `sessions` table,
  delivered as an `HttpOnly` cookie and (for cross-origin dev) a JSON `token`.
  Logout revokes the session server-side.
- The `/verify/:id` page HTML-escapes all member data and sends a strict CSP +
  `noindex`. Enable **Cloudflare Rate Limiting** on `/api/register`,
  `/api/member-login` and `/verify/*` before public launch.
- Phone numbers are normalized to a stable Nigerian local format and emails are
  lowercased before storage; uniqueness is enforced case-insensitively in D1.

## 6. Current Phase 1 limitations

- No password recovery flow yet.
- G WORLD ID is persistent in D1.
- Browser localStorage only remembers the last member on that device (name +
  G WORLD ID + session token); D1 is the source of truth.
- Payment is a manual OPay transfer with admin review. Access unlocks only
  after an administrator approves the payment server-side. This remains an
  account-wide access decision, not a course-specific entitlement.
- Certificate issuance is paused until course completion can be verified by the
  service. Existing server-issued certificates remain viewable.
- Admin-managed JAMB and information content is available; pathway curriculum
  remains source-managed. Per-course authorization, payment reconciliation,
  password recovery and platform rate limiting still need separate work or
  operational verification.

## 7. Tests

```bash
npm test           # node --test — API, content, routing and rendering suites
npm run test:dom   # builds the app and drives it in jsdom end to end
npm run check:deploy -- --base=<url>   # verifies a deployed environment
```

`test:dom` needs the `jsdom` dev dependency; it skips with a message when the
package is absent rather than failing.

`.github/workflows/verify.yml` runs `npm ci`, both test suites, `npm run build`
and `wrangler deploy --dry-run` on every pull request and on `main`. Cloudflare
Workers Builds runs the same `npm ci` step, so a stale lockfile fails in the pull
request instead of blocking a production deploy.

### Dependencies and the lockfile

`npm ci` refuses to install when `package-lock.json` does not match
`package.json`. Never edit dependency fields in `package.json` by hand; use the
CLI so the lockfile is rewritten with it:

```bash
npm install jsdom --save-dev     # adds the dependency AND updates the lockfile
npm install --package-lock-only  # refreshes only the lockfile
npm ci                           # the check Workers Builds performs
```

Commit `package-lock.json` with the change. `engines.npm` and a `packageManager`
range are ignored by Workers Builds; the lockfile is what matters.

## 8. Production deploy checklist

1. Apply schema (fresh: `schema/schema.sql`; existing DB: apply every missing
   file in `schema/migrations/` in order). This Worker requires migrations
   `001`–`005`, including settings, managed content and payment idempotency;
   `/api/ready` checks the complete schema.
2. `npm run build && npx wrangler deploy` (root `wrangler.toml` — single
   origin, SPA + API together). Cloudflare Workers Builds runs `npm ci`, so the
   committed `package-lock.json` must match `package.json`.
3. Set production vars/secrets:
   - `ALLOWED_ORIGINS = "https://your-g-world-domain"`
   - `ENVIRONMENT = "production"`
   - `npx wrangler secret put ADMIN_ACCESS_CODE` (and/or create `admin_users` rows)
4. Enable **Cloudflare Rate Limiting** rules on `/api/register`,
   `/api/member-login`, `/api/admin/verify` and `/verify/*`.
5. Verify the deployment (see below), then smoke: `/api/ready` returns 200 (it
   probes eight tables) → register → card QR → scan
   `/verify` on a phone → login → open Learning paths → save an answer and
   reload to confirm it synced →
   send support message → submit payment → admin approve → confirm
   `access: true` on `/api/payment/status`.
6. Payment details can then be changed from **Admin → Settings** (stored in
   the `settings` table) without code changes.

### Verifying a deployment

```bash
npm run check:deploy -- --base=https://g-world.ogundeyielijah13.workers.dev
```

The script checks the things that have broken in production before, and names the
fix when one fails:

| Check | Failure means |
| --- | --- |
| `GET /api/ready` | 503 → required schema is missing or unavailable; apply the pending migrations |
| `GET /api/learning/state`, `GET /api/learning/certificates`, `POST /api/learning/certificate` without a session | 401 → correct; 503 → learning tables missing; 404 → the deploy predates the workspace |
| `GET /api/stats` | 200 with aggregate totals only |
| `GET /` | 200 HTML with a hashed bundle; skipped when pointed at the API-only dev server |

Exit code is `0` only when every check passes, so it can gate a release or a
monitor. `--base` defaults to `http://127.0.0.1:8787` for the local stack.

## Frontend experience

The original entrance, member identity and learning-area structure are retained.
The homepage uses the original three G WORLD learning-area slides, with a
**5-second** loop, previous/next, dots and pause/play. It has no article-feed
or content-API dependency. CTAs open Courses, Tech Skills and JAMB respectively.
The hero follows the supplied educational homepage reference: a black/blue
rounded panel, left-aligned white headline, two CTAs, prominent educational scenes
in rounded photo frames with blue accents and a floating learning badge. A learning-path strip
slightly overlaps the panel below. The composition stacks on smaller displays,
keeping both the education imagery and controls available. The hero and shared pages
use the X-inspired black, neutral gray, white and blue palette.
The 900 ms overlapping crossfade and subtle image zoom are retained. The optimized
local WebP education images are warmed before transitions.
Each slide also retains its own locally hosted library-interior, computer-lab or campus background, distinct from the foreground student photo under
a black-to-blue gradient overlay on every loop;
first-slide loading has high priority. Failed images hide only the illustration,
leaving readable copy. Artwork notes are in `public/assets/hero/README.md`.
Reduced motion disables rotation and animations; hidden tabs suspend the timer.
Navigation tears down the slider timer and listeners. The original account
endpoints are retained; the audit now validates remembered sessions with `/api/me`
before showing the member homepage.

### Navigation

The shared header follows the reference composition: G WORLD branding on the
left, compact central navigation and theme/account actions on the right. Active
sections remain highlighted on their child pages. Member routes are Home,
Learning paths, Mentors, JAMB, Resources and Support; admin screens use the same
header with their own administration links. Below 1000 px, links collapse into
an accessible menu with expanded state, Escape dismissal (returning focus to
the toggle), outside-click dismissal and close-on-navigation. Theme and logout
remain available on mobile without opening the menu. Existing account actions
are retained rather than adding a dummy registration CTA for signed-in members.

### Homepage welcome section

The section after the hero follows the supplied reference: graduate imagery and
an inset classroom scene on the left; a welcome heading, personalised greeting,
introductory copy and three study benefits on the right. It keeps the member's
name and permanent ID, and a working CTA opens Courses. Only three aggregate
metrics are displayed: Total achievements, Total students and Total instructors.
The welcome section currently uses owner-requested placeholder totals: **20
achievements, 30 students, 10 instructors**, defined in `src/metrics.js`. These
are explicitly labelled placeholders and are not fetched from or overwritten
by `/api/stats`. The existing aggregate endpoint remains available for future
live integration; it is not used by the welcome counters during placeholder mode.
Images are illustrative and AI-generated (see
`public/assets/welcome/README.md`). The layout stacks on mobile and uses the
existing black/blue and light theme tokens. Other pages and the hero are unchanged.

### Pathway showcase and reference-inspired homepage sections

The three-faculty directory was retired when the 2027 pathways arrived. The home
page now introduces six flagship pathways (Data Analytics, Financial Analysis,
Development Intelligence & MEAL, Project Management, AI & Automation, Digital
Marketing & Growth) from `src/academy/pathways.js`, each card opening the pathway
inside the learning workspace, with a "View all 22 pathways" action beside it.
The workspace is where the full curriculum, video classroom, mentor directory,
laboratory, AI toolkit, library, career office and progress records live.

The homepage keeps its subject-highlight band, learning invitation,
access-comparison cards, study-principle cards, learning-resource layout and
multi-column support footer. The subject band now points at the four workspace
areas that replaced the old Tech Skills screens: video classroom, mentor
directory, practical laboratory and AI toolkit. Sections use the reference layout
but keep the black/blue palette. The reference's signup form becomes a useful
signed-in learner checklist; its testimonials become clearly named study
principles (no fabricated endorsements). Pricing reflects free exploration and the
existing one-time payment setting, not fictional subscriptions. Footer and
pathway links are real SPA actions. Payment remains reachable from the access card
and from the workspace sidebar. No new registration workflow is introduced.

### Shared footer

`homeFooter()` in `src/home-sections.js` is the only footer. The render pass in
`src/main.js` (`applySharedFooter`) removes any older page-level footer and appends
that one component to every member page — subpages, JAMB, resources, support,
payments and each workspace screen (where it sits in the content column, not inside
the article padding). Pre-login flows (splash, entry, onboarding, sign-in) and the
printable member card keep their own composition. Adding a link to the footer once
therefore updates it everywhere.

### Workspace sidebar

The navigation is collapsible, on both layouts, from the same toggle in the top bar:

- Desktop — the toggle (or the ✕ inside the sidebar) collapses the column to zero
  width, the content reflows into the space, and the preference is remembered in
  `localStorage` across navigation and reloads.
- Mobile (≤720 px) — the sidebar is a drawer with a scrim. It closes when the
  navigation is used, when the content is tapped, when the scrim is clicked and on
  `Escape`; interacting inside it does not close it. Background scrolling is locked
  while it is open (`body:has(.ws-sidebar.open)`), so there is no scroll bleed.
- The toggle always exists — never mobile-only — and reports `aria-expanded` plus
  `aria-controls`.

### Theme tokens

`src/style.css` declares every colour, surface and shadow once, for dark and light,
at the top of the file: brand, text, surfaces, borders, elevation
(`--g-shadow-xs…lg`, `--g-focus-ring`), the logo plate, the footer band, overlays and
semantic text colours. Components consume tokens; `src/workspace.css` re-expresses
the migrated workspace through the same set. `test/theme.test.js` enforces it:

- every colour token is declared for both themes
- no rule outside the documented fixed palettes (dark hero stage, splash, printed
  certificate, member card) hardcodes a colour
- every `box-shadow` comes from the elevation scale
- the token pairs that carry text meet 7:1 (body), 4.5:1 (secondary/muted, footer,
  links, errors) and 3:1 (accent icons) in both themes
- the logo plate stays dark and distinct from the page surface

The logo itself is untouched: a compact dark plate (padding, 12 px radius, hairline
border) sits behind the same `/assets/gworld-icon.png` in the header, the footer and
the workspace sidebar.

### Subpage design system

`src/page-design.js` enhances existing screens after rendering without replacing
forms or action handlers. Learning, faculty, course, JAMB, resource, support and
admin pages have two-column editorial heroes, compact home breadcrumbs and local
SVG artwork. Each supported route has its own distinct topical drawing (not a
recoloured or renamed copy): for example Excel uses a worksheet, Python a
terminal, biology a leaf, economics intersecting market curves and support
conversation bubbles. Artwork is decorative, dependency-free and uses the
current theme's colours. Account entry, registration and login have distinct
welcome copy and illustrations; the security gate has a compact lock drawing.
The member ID card and homepage slideshow are intentionally not replaced.

Content grids use three columns at desktop, two at tablet and one at mobile;
two/four-item groups use two balanced desktop columns, and single-item groups
span the available width. Cards have equal-height rows, consistent icon/number
placement, aligned action links, keyboard focus indicators and wrapping for long
content. Forms, payment/status panels, section headings and the homepage's
learning-links directory share the spacing system. Payment approval remains
manual and account-wide. Managed content publication does not replace the
source-managed learning curriculum.

### Shared educational interface

All existing screens share refined type sizing, generous line height, consistent
stroke SVG icons, clear card affordances, aligned forms and responsive spacing.
Noninteractive roadmap cards do not show navigation affordances. Primary actions
retain X blue, with darker small-text accents on white for readability. A skip
link and focus management support keyboard navigation, form controls have visible
focus, and slider controls have larger touch targets. The desktop account screens
have a learning introduction alongside the form, hidden on smaller displays.
Research, academic and opportunities hubs include evergreen getting-started
guidance alongside information updates published through the admin console.

Browser regression tests (after `npm install`):

```bash
npx playwright install chromium
npm run test:browser
```

These tests use a local presentation fixture and mock the settings request;
they do not require a production account or exercise payment/authentication APIs.

### Distinct section photography

The faculty showcase and learning-resource stories now use six separately
composed, generated editorial photographs in `public/assets/sections/`: a
management seminar, a recording studio, microscopy, a programming desk, an
overhead study planner and academic research notes. None reuse the homepage
hero or welcome photographs. Faculty identity is kept consistent when the same
card appears in the directory. These are illustrative images, not actual
G WORLD facilities, staff, students or endorsements. The optimized WebP files
are approximately 46–66 KB each, lazy-loaded, with large PNG intermediates
removed. See the asset folder's README for provenance.

### Local login health check

With `npm run dev:full` running, use `npm run check:auth`. This local-only smoke
test checks the frontend proxy, authentication-table/column readiness, registration, duplicate
rejection, incorrect passwords, successful sign-in, authenticated access,
logout and session revocation. It creates a randomly named temporary account
with an in-memory generated password and removes its local records afterward.
It does not accept a production URL or credentials and does not print tokens.

`GET /api/health` checks API liveness. `GET /api/ready` additionally checks that
the authentication tables are queryable; it returns a generic 503 if they are
unavailable and never returns member records or database diagnostics.

### Audit corrections

Startup now verifies remembered sessions with `/api/me` rather than trusting a
cached name/ID. An unavailable API shows the entry screen with a connection
notice; an invalid session is cleared. Requests have a 12-second timeout.
Frontend-only browser layout tests mock `/api/me` explicitly; they are not proof
of real authentication. The separate `check:auth` command exercises the live
local API and D1 database.

`/api/ready` checks the required columns for member authentication, sessions,
admin lookup, profiles, registration auditing, payments, settings, managed
content and the learning workspace—not just the existence of tables. It is
read-only and is not a migration runner.
The schema initializer is idempotent for fresh databases but does not upgrade
existing tables; use reviewed migrations for existing production databases.
Root `wrangler.toml` now defaults to `production` and same-origin access. The
separate `worker/wrangler.toml` remains local/development. Credentialed CORS is
returned only for explicitly allowlisted origins. Cross-site deployments still
need correct cookie/Bearer-token handling and deployment-specific validation.

The existing access model is account-wide: `hasActiveAccess()` accepts any
approved payment. New homepage copy no longer claims per-course entitlements.
Certificate issuance remains disabled because progress is member-editable.
No production migration, account reset, payment approval or deployment was
performed during this audit.

The full session review, corrected defects, remaining launch risks and exact
verification scope are recorded in [`docs/session-audit.md`](docs/session-audit.md).
