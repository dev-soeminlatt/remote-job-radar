# Security and privacy

This portfolio is a clean source snapshot. No original Git history, candidate documents, application records, credentials or production identifiers are included. Screenshots and fixtures are synthetic.

Local servers bind to loopback and are intended for a trusted single-user computer. They are not protected by a login screen. Do not forward their ports or run public previews. Production mode separately requires validated Cloudflare Access JWT signatures, issuer, audience, expiration and exact owner identity, plus canonical-host validation. Missing required configuration fails closed.

Write requests require the expected origin and CSRF header. Imported content is untrusted text; URLs and request data are validated. Gmail tokens are encrypted using a separately supplied secret; the encryption key and client secret must never be committed. The read-only Gmail scope is not label-limited by Google: label/sender restrictions are enforced by this application. Do not connect an account just to evaluate the demo.

Actual `wrangler.production.jsonc`, `.dev.vars`, environment files, private profiles, references, backups and local databases are ignored. Review `git diff --cached` before every public push. Gitignore does not remove already tracked files or secrets from history. If a real secret is ever committed, revoke it immediately and clean the affected history before publication.

The production example contains deliberately unusable account identifiers. No real owner email or OAuth credentials are supplied. The application does not submit applications, send emails, scrape restricted portals or bypass source access controls.

Report vulnerabilities privately to the repository owner through GitHub private vulnerability reporting if enabled. Do not post credentials or personal records in public issues.
