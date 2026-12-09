# Google sign-in (VIT accounts)

## Flow
1. The browser shows the Google Identity Services button and gets a signed **ID token** (`credential`).
2. It POSTs that token to `POST /api/auth/google`.
3. The server verifies the token's signature, audience and expiry with Google, then applies the VIT policy:
   email verified, domain in `ALLOWED_EMAIL_DOMAINS`, and the `hd` claim equal to that domain.
4. On success it upserts the user (keyed on Google's stable `sub`) and sets an httpOnly, SameSite=Lax session cookie.
5. `GET /api/auth/me` returns the current user; `POST /api/auth/logout` clears the cookie.

Why `hd` as well as the email domain: `hd` only appears for accounts managed by that Workspace domain, so a
personal Google account that happens to use a VIT address is refused.

## Google Cloud setup
1. Console > APIs & Services > OAuth consent screen. Choose **Internal** if you can. Otherwise External; the `hd` check still enforces VIT-only.
2. Credentials > Create OAuth client ID > Web application.
3. Authorised JavaScript origins: `http://localhost:5173` (and your production origin). No redirect URI is needed for the button flow.
4. Put the client ID in `server/.env` as `GOOGLE_CLIENT_ID` and in the client as `VITE_GOOGLE_CLIENT_ID`.

## React client sketch
```tsx
// index.html: <script src="https://accounts.google.com/gsi/client" async></script>
import { useEffect, useRef } from "react";

export function GoogleSignIn({ onSignedIn }: { onSignedIn: (u: any) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const g = (window as any).google.accounts.id;
    g.initialize({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      callback: async ({ credential }: { credential: string }) => {
        const r = await fetch("/api/auth/google", {
          method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
        });
        const body = await r.json();
        if (r.ok) onSignedIn(body.user); else alert(body.error);
      },
    });
    g.renderButton(ref.current, { theme: "outline", size: "large" });
  }, []);
  return <div ref={ref} />;
}
```
Serve client and API from one origin in production (or proxy `/api` in Vite dev) so the cookie is first-party.

## Notes
- `requireAuth` re-loads the user on each request, so deleting a user or removing an admin takes effect immediately.
- Admin role is driven by `ADMIN_EMAILS` and re-applied at every login.
- Mutating requests must carry an `Origin` in `CLIENT_ORIGINS` (CSRF guard).
- Not included yet: a nonce on the ID token, session revocation lists, and rate limiting beyond `/api/auth`.
