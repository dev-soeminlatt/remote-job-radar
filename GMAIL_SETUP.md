# Optional local Gmail setup

Skip this entirely for the portfolio demo. No credentials or connected account are included.

1. In your own Google Cloud project, enable the Gmail API and configure the OAuth consent screen. For testing, add only your intended test user. Create a **Web application** OAuth client.
2. Add `http://127.0.0.1:8787/api/gmail/callback` as an authorized redirect URI. Keep the consent scope to `https://www.googleapis.com/auth/gmail.readonly`; no sending or modification permissions are needed.
3. Download the client JSON into ignored `private/google-oauth.json`. Run `npm run gmail:configure`. The helper writes ignored `.dev.vars`, generates an encryption key and restricts file permissions. Never print or commit either file; do not rotate an encryption key while relying on tokens encrypted with it.
4. Restart `npm run dev`. In Auto-Scan & Sources, expand Gmail settings, choose the `JobRadar` label and allowed recruitment platforms, and explicitly authorize the connection.
5. Label only the recruitment alerts you intend to process. Run a manual Gmail scan. The application does not modify messages, send mail or automatically apply for jobs.

Google's read-only scope can read the mailbox; label and sender limits are application controls. Consent-mode restrictions and token expiry can require reconnection. Jobs parsed from email remain provisional, retain attribution and are subject to duplicate/eligibility checks. Disconnect revokes access and removes stored tokens. Dashboard backups exclude OAuth secrets.

Production OAuth configuration is outside this local portfolio setup. Do not copy local credentials to a cloud environment.
