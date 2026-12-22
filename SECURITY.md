# Security

## Reporting
Email the maintainer privately. Do not open a public issue for security problems.

## Baseline controls
- Row-level security on every table (enforced in CI).
- Service-role key only in edge functions and workers; the app ships only the anon key.
- API keys restricted by API and by server IP / app signature; budget caps and alerts on every paid service.
- Secret scanning (gitleaks) on every push; Dependabot for dependencies.
- Check-in anti-fraud: in-app camera only, GPS radius check, receipt fingerprint uniqueness, receipt time vs GPS time window, trust score, rate limits.
- Abuse controls: only verified visitors can post verdicts; notes moderated; no comment threads.
- Mobile: follow OWASP MASVS L1 before public launch.
- Before public launch: short external review by a freelance mobile developer / security reviewer.
