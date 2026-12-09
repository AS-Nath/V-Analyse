# Running it locally

You need Node 20+, a MongoDB, and a Google OAuth client (the app only signs in with VIT Google accounts).

1. **MongoDB**: `docker run -d -p 27017:27017 --name cohort-mongo mongo:7` (or any local MongoDB).
2. **Google OAuth client**: follow "Google Cloud setup" in `docs/AUTH.md`. Authorised JavaScript origin: `http://localhost:5173`.
3. **Server**
   ```
   cd server && npm i && cp .env.example .env
   ```
   Edit `.env`: set `GOOGLE_CLIENT_ID`, `SESSION_SECRET` (`openssl rand -base64 48`), and `ADMIN_EMAILS` to your own VIT address
   so you get the Admin button. Then `npm run dev` (API on :4000; `.env` is loaded automatically).
4. **Client**
   ```
   cd client && npm i && cp .env.example .env     # set VITE_GOOGLE_CLIENT_ID to the same client id
   npm run dev                                    # http://localhost:5173
   ```
5. **Sign in** with your VIT account. As an admin, use **Admin** to create a class; students find it by course code, slot or faculty.

## Trying it without a real class
`cd server && npm run seed` creates `DEMO101` with 40 synthetic students (they use `@seed.invalid` addresses and can never sign in).
Search for `DEMO101`, open it, and enter your own marks to see standing, targets and grade odds. FAT and later assessments are empty, so
there is something left to simulate. `npm run seed -- --clean` removes everything the seed created. It refuses to run if `NODE_ENV=production`.

## Tests
`cd engine && npm test` · `cd server && npm test` (no database needed; they use an in-memory store) · `cd client && npm run typecheck`.

## Not verified yet
The MongoDB code (`server/src/data/mongoStore.ts`, `server/scripts/seed.ts`) and real Google sign-in have not been run against live services,
because the development sandbox could not install MongoDB or reach Google. Expect to shake out small issues on first run.
