# Local database and migrations

`npm run setup:demo` creates an ignored synthetic profile and runs the same local schema setup used by the application. Re-running setup does not overwrite an existing profile or job data.

| Table | Purpose |
| --- | --- |
| `profile` | Singleton candidate profile JSON |
| `jobs` | Job JSON, revision, canonical URL and source identity indexes |
| `events` | Per-job audit history with a foreign key to jobs |
| `meta` | Generation counter for concurrency and restore checks |
| `guard` | Transaction constraint used to reject stale or overlapping writes |
| `recovery` | Chunked pre-restore recovery snapshot |
| `discovery` | Source configuration and scan history |
| `scan_lock` | Discovery lease preventing overlapping scans |
| `gmail_secrets` | Encrypted Gmail token material, excluded from exports |
| `scheduler` | Schedule configuration, heartbeat and run history |
| `scheduler_lock` | Scheduler lease |

Contacts, drafts, communication records, interviews and reminders are fields in validated job JSON. Application edits and audit events are committed atomically using D1 batches and revision/generation guards. URL and provider identity indexes complement application-level duplicate checks; distinct vacancies are not blindly merged by title.

Migrations are applied in filename order by Wrangler. The `0002` migration transforms recovery storage; later migrations add discovery, encrypted Gmail secrets and scheduling. Inspect the SQL files for exact columns and constraints. Never edit an already-applied migration; add a new version.

Before upgrading, export a backup from the dashboard and keep it outside Git. The restore preview validates its schema and checksum, and replacement restore is atomic with a recovery snapshot. A checksum detects corruption, not a maliciously modified backup; only restore trusted files. Keep an offline copy before recovery operations. No remote database or migration is needed for the demo.
