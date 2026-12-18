# Remote Job Radar

A local-first workspace for discovering remote software engineering roles, evaluating fit and tracking applications. Built with **Angular, TypeScript, Cloudflare Workers and D1**, with deterministic matching and a deliberate boundary between automation and human decisions.

Discovery, evaluation and email preparation are automated; applications and emails are always submitted manually. This portfolio edition contains **synthetic examples only** and runs without accounts, credentials or paid services.

![Dashboard with synthetic vacancies](docs/screenshots/dashboard.png)

<details><summary>Mobile dashboard</summary>

![Mobile dashboard with synthetic vacancies](docs/screenshots/mobile.png)

</details>

## Features

- Responsive dashboard with search, filters, posting-date sorting and application history.
- Public API adapters for Jobicy, Remotive, Himalayas, Remote OK, Greenhouse, Lever and Ashby. Source selection, scan history, bounded retries and individual failures are handled independently. Availability depends on each provider; WWR automatic discovery is disabled.
- Fully remote discovery policy, rolling 90-day posting window and separate handling of unknown dates. Myanmar eligibility is assessed separately from technical fit; incomplete evidence requires review. Saved applications remain accessible.
- Explainable resume-profile matching, mandatory-skill gaps, resume recommendations and cross-source duplicate detection.
- Multiple recruiter contacts with provenance, editable email templates, manual communication tracking, follow-up reminders and daily summaries.
- Optional label-scoped Gmail alert import through read-only OAuth, with encrypted token storage. Optional local schedules require a running process. Neither is needed for the demo.
- Versioned SQL migrations, optimistic concurrency, atomic history updates, checksum-validated backup preview/restore and recovery snapshots.
- Production-mode security implementation: Cloudflare Access JWT verification, owner authorization, canonical-host checks, CSRF checks and security headers. Local development binds to loopback; this repository does not deploy infrastructure.

## Architecture

```mermaid
flowchart LR
  UI[Angular dashboard] -->|HTTP JSON API| API[Worker API]
  UI --> Rules[Shared TypeScript validation and matching]
  API --> Rules
  API --> DB[(Local D1 / SQLite)]
  API -->|Read-only discovery| Sources[Public job APIs]
  API -. Explicit opt-in .-> Gmail[Gmail API / OAuth]
  Scheduler[Optional local scheduler] --> API
```

The same Worker code runs locally in Wrangler/Miniflare. Contacts, drafts and reminders are validated within job records; application events are stored separately. Angular renders imported content as text, never raw provider HTML.

## Run locally

Prerequisites: **Node.js 24**, npm and Git. No Cloudflare login is required.

```sh
git clone https://github.com/dev-soeminlatt/remote-job-radar.git
cd remote-job-radar
npm ci
npm run setup:demo
npm run dev
```

Open **http://127.0.0.1:4200**, then choose **Add sample data**. The synthetic profile has no resume files; resume versions remain unavailable until explicitly added. Setup preserves any existing profile and records. Stop the development processes with Ctrl+C.

The Worker listens on `127.0.0.1:8787`; Angular proxies `/api` to it. Do not expose the development servers to a public network. No scheduled source scans or Gmail connection are activated by setup. Public-source scans are explicit and may make external requests.

For personal use, edit the ignored `private/profile.json` from the example structure. Only record facts supported by your resume. Keep resume files under ignored `references/`; never commit them. `npm run setup -- --refresh-profile` validates referenced resume hashes before updating the local profile. Existing jobs and history are preserved. The portfolio's salary scoring uses a clearly labeled **synthetic SGD 3,000/month preference**, not a real candidate's expectation.

## Structure and database

| Path | Responsibility |
| --- | --- |
| `src/` | Angular dashboard, source controls and preparation interfaces |
| `worker/` | API, security, discovery adapters, Gmail and scheduler services |
| `shared/` | Models, validation, matching, eligibility and duplicate rules |
| `migrations/` | Ordered D1 schema migrations |
| `scripts/` | Local setup, development, checks and optional packaging tools |
| `tests/` | Synthetic unit, integration, security, performance and browser tests |
| `examples/` | Synthetic profile configuration |

The schema contains `profile`, `jobs`, `events`, `meta`, `recovery`, `discovery`, `scan_lock`, `gmail_secrets`, `scheduler` and `scheduler_lock` tables. `jobs` holds validated JSON plus indexed identity fields; `events` references its job. Versioned migrations also evolve recovery storage. See [database notes](docs/DATABASE.md).

`npm run setup:demo` applies all local migrations. To apply later migrations without changing the profile:

```sh
npx wrangler d1 migrations apply radar-local --local --persist-to .local/state
```

Data persists under ignored `.local/state`. Export a backup through the dashboard before changes; preview and restore it through the dashboard. Gmail credentials/tokens are excluded from exports and require reconnection. Never use `--remote` for the local workflow.

## Tests and production build

```sh
npm run test:all
npm run typecheck
npx playwright install chromium
npm run test:browser
npm run build:production
```

Stop the development servers before browser tests (ports 4200/8787). Tests use isolated synthetic databases and mocked provider responses, not personal accounts. `PLAYWRIGHT_CHANNEL=msedge` can select an installed Edge browser instead. Individual suites are available through `test:discovery`, `test:gmail`, `test:security`, `test:integration` and the other package scripts.

The production build checks the asset allowlist and CSP compatibility. Private directories are outside the asset root. `wrangler.production.example.jsonc` contains placeholders only; the actual production configuration is ignored. Local operation is the supported portfolio path, and cloud deployment is neither required nor performed.

## Security and limitations

- Never commit resumes, job records, backups, OAuth files, tokens or local databases. See [security notes](SECURITY.md).
- The current dependency audit has no runtime advisories, but development-tool advisories remain. See the dated [verification and privacy review](docs/PORTFOLIO_REVIEW.md) for results and limitations.
- Source access, rate limits and posting dates vary; a successful API response does not prove a vacancy is still open or accepts Myanmar applicants. No restricted-platform scraping or anti-bot bypass is implemented.
- Matching is rule-based and provisional until requirements and geographic evidence are reviewed. It is not an AI hiring prediction. Salary comparisons do not convert currencies.
- Resume recommendations select among versions; they do not generate or modify finalized resumes. Email preparation never sends mail or implies an application was submitted without a recorded status.
- Scheduling works only while the application and scheduler are running. Gmail is optional and requires a separately authorized Google OAuth application; the API scope can read the mailbox, while application logic restricts processing to the configured label and allowed senders.
- Large backup workloads may exceed cloud free-tier CPU limits. Local verification and synthetic performance tests do not establish cloud capacity.

Potential improvements include more provider-specific parsing fixtures, configurable geographic policies and bounded discovery batches. These are future work, not claims of completed functionality.
