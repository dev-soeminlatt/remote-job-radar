# Portfolio verification — 18 December 2026

This is an isolated, sanitized source snapshot prepared for public review. It is not a copy of the developer's application database or deployment environment.

## Publication boundary

Included: Angular UI, shared TypeScript domain logic, Worker API and adapters, five SQL migrations, setup/validation scripts, synthetic automated tests, lockfile, local configuration, placeholder production configuration, synthetic profile example, documentation and two synthetic screenshots.

Excluded: personal resumes/references, candidate profile, application records, contacts, drafts, email messages, OAuth files/tokens, actual production configuration, local databases, backups, logs, operational project history, dependencies, build outputs and temporary files. Existing operational planning/progress documents were replaced by concise public documentation. No prior project Git history existed; the portfolio has a new, clean history.

Review covered the allowlisted source/configuration/test files, documentation and screenshots, plus tracked paths and Git history. Checks searched for credential-shaped strings and known private profile/deployment identifiers without printing their values. Screenshots were generated from synthetic fixtures and visually reviewed. Private data was never used to generate screenshots. Automated scanning is a guard, not proof against every possible disclosure.

## Verification

- Fresh local clone: lockfile installation and all five local migrations, using the synthetic demo profile without personal credentials.
- 74 unit, integration, security and performance tests passed against the patched dependency set.
- Type checking and production build/asset allowlist checks passed.
- All 12 browser tests passed in Chromium, including desktop/mobile screenshot capture. Browser regressions exercise tracking, backup/restore, source settings, duplicate/filter behavior, preparation and reminders. Synthetic reminder cleanup is date-independent, and discovery tests await persistence acknowledgments and scan completion before navigating.
- Security coverage includes JWT signature/claims/owner validation, canonical host, CSRF, OAuth state reuse, encrypted tokens, private-file denial and production configuration failing closed.

## Dependency advisory limitations

`npm audit` on this date reports **0 runtime advisories** (`--omit=dev`), **0 critical**, **1 high** and **14 moderate** across development dependency chains. The remaining underlying packages are `tar` (high), `css-what`, `glob` and `minimatch` (moderate). Several reported entries represent downstream packages affected by the same issue, not separate root vulnerabilities.

Compatible updates removed the critical `cross-spawn` advisory; same-major `ws` and `semver` overrides address additional development-tool findings. Angular remains on major version 21. Breaking dependency upgrades were not forced. Remaining advisories matter when development tools process hostile archives, selectors or patterns; loopback binding is not a fix for those issues. Use trusted inputs and review upstream patches before broader tooling use. This review does not claim a vulnerability-free dependency tree.

## Final publication review

The owner approved publication to `dev-soeminlatt/remote-job-radar`. The final review repeated the committed-file/history privacy guard, Git integrity check, private-identifier scan and runtime dependency audit. The README, Mermaid architecture diagram, synthetic screenshots, local setup and testing instructions were reviewed. The known GitHub account in the clone URL is intentionally public, not a leaked private identifier.

The remaining high-severity development dependency was rechecked: `tar@7.5.24` is the latest 7.x release. Its parents, `node-gyp@12.4.0` and `pacote@21.5.1`, require `^7.5.4` and `^7.4.3` respectively. No patched version within those ranges was available. For example, [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) affects versions below 8.0.0; other current advisories also affect early 8.x releases. An unverified major override was deliberately not forced. The unresolved audit remains 1 high and 14 moderate development findings, with 0 runtime findings. Avoid untrusted archives and reassess upstream compatibility before upgrading this dependency chain.

Publication includes only this clean source repository. It does not deploy the application, connect Gmail, activate paid services or modify the original working project and personal data.
