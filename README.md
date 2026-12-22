# UnHype

"Worth the hype?" — honest, verified verdicts on viral food spots. Launching in Hyderabad, food first.

Share a Reel, Short or video to UnHype and see what people who **actually went** thought:
**Hau, worth it** · **Nakko, overhyped** · **Kya baat, hidden gem**.

## Repository layout

| Path | What lives there |
|---|---|
| `apps/mobile` | Expo (React Native) app: share target, verdicts, check-in with GPS + on-device receipt reading |
| `supabase` | Postgres schema (PostGIS), row-level security, edge functions, config |
| `workers` | Python batch jobs on CPU: dish matching, Hype Score / Hype Gap |
| `data` | Seed data such as the Hyderabad dish list |
| `docs` | Architecture, privacy data map, account setup |

## Ground rules

1. **Row-level security on every table.** CI fails otherwise.
2. **No secrets in the repo.** Use `.env` locally (see `.env.example`), GitHub / Supabase / EAS secrets elsewhere. CI scans with gitleaks.
3. **No frontier-model API calls.** On-device ML, open models on CPU, batch GPU only if ever needed.
4. **Frugal by default.** Cache per venue and per video; costs should grow with venues, not users.
5. **Privacy (DPDP Act).** No raw receipt images stored. Location read only at check-in. Users can delete everything.
6. **Opinions, not allegations.** Verdicts are about taste and hype. No hygiene/fraud claims, no negative creator labels.

## Running locally

```bash
# Mobile app
cd apps/mobile && npm install && npx expo start

# Workers
cd workers && pip install -e ".[dev]" && pytest

# Database (needs Docker)
npx supabase start && npx supabase db reset
```

Plans: [brainstorm and direction](https://claude.ai/artifact/XpBBSSGxrWC1aTt6zh8RzG) · [build plan](https://claude.ai/artifact/U5LdqrJzDnZ3y33L4rY3SX)
