# Instructions for AI agents working on UnHype

The product owner (Ujjwal) is a designer, not a developer. Agents build; Ujjwal designs, decides and tests on a real Android phone.

- Follow the ground rules in README.md. They are not optional.
- Every new table: enable RLS in the same migration and add explicit policies. Writes that need verification go through edge functions with the service role.
- Never put the service-role key, API secrets or keystores in client code or the repo.
- No calls to frontier LLM APIs anywhere in the product. Prefer on-device (ML Kit / Apple Vision) or open models on CPU.
- Don't download or re-host other people's Reels/Shorts. Use official APIs and metadata only.
- The app lives in `apps/mobile`; read `apps/mobile/AGENTS.md` before touching it (Expo APIs change every SDK).
- Builders don't review their own work: open a PR and have a separate review / security pass.
- Run before declaring done: `npm run typecheck` (apps/mobile), `ruff check . && pytest -q` (workers).
- Write user-facing copy in the playful UnHype voice; keep it kind, never defamatory.
