# Cohort Analytics (MERN)
- `engine/`  TypeScript grading + aggregation engine (pure, deterministic). `cd engine && npm i && npm test`
- `server/`  Express + Mongoose API. `cd server && npm i && cp .env.example .env` then fill it in (see `docs/AUTH.md`), then `npm run dev`; tests: `npm test`
- `client/`  React (Vite). `cd client && npm i && cp .env.example .env` (set `VITE_GOOGLE_CLIENT_ID`), then `npm run dev`. Dev server proxies `/api` to :4000. Imports the engine directly, so what-if previews are instant.

Start with `docs/LOCAL.md` to run it; routes are in `docs/API.md`.

Privacy rule: API routes only ever return the caller's own marks plus aggregate statistics.
