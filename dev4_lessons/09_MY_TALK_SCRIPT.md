### Slide 1 — Opening: The Bank Inside SyncSpace

When people look at SyncSpace, they see watch rooms, live chat, and shared Firefox browsers. What I built is the bank sitting underneath all of it: two standalone microservices — an authentication service and a HashiCorp Vault secret manager. I refused to mix passwords, signing keys, and rooms into one big server, because our main backend has the largest attack surface. By isolating identity into its own service, our backend never even receives the JWT signing secret — so even if someone broke into it, they still could not forge a single admin token.

---

### Slide 2 — The Tech Stack & Why I Chose Each Tool

For the authentication service, I used Node.js 22 with Fastify 5 in plain JavaScript, and PostgreSQL with the raw `pg` driver. I chose Node.js to stay aligned with our team's stack, and Fastify because it is fast, subject-approved, and validates every request with built-in AJV JSON Schemas. I turned off Fastify's default `removeAdditional` setting so Mass Assignment — like sneaking `"globalRole": "ADMIN"` into a signup — is rejected with a 400 before my code even runs. For the database, I chose raw parameterized SQL (`$1, $2`) inside an isolated `auth` schema instead of an ORM: zero SQL injection, full control over every query, and zero collisions with my teammate's Prisma tables in `public`.

---

### Slide 3 — HashiCorp Vault: Real Server Mode & The Locksmith Who Leaves

To replace plaintext `.env` secrets, I deployed HashiCorp Vault 1.21 in real Server Mode — never `-dev` mode, which stores unencrypted secrets in RAM and wipes them on restart. Vault runs on an `internal: true` Docker network with zero host ports, no web UI, and AES-256-GCM disk encryption, with `disable_mlock` enabled so it runs cleanly inside 42's rootless Docker. I also deleted the 24/7 unseal container because keeping it alive leaves the Unseal Key and Root Token mounted forever. Instead, my one-shot `vault-init` script unlocks Vault, generates 256-bit random keys on first boot, enables an HMAC-hashed audit log, creates three read-only service tokens, and exits — leaving zero live containers holding master keys.

---

### Slide 4 — The `minishell` Trick: Secrets in Private Child RAM Only

Vault is pointless if secrets leak back into Docker environment variables where `docker inspect` prints them in plaintext. To solve that, I borrowed directly from 42's `minishell`: `fork` and `execve`. I wrote a 32-line, zero-dependency wrapper called `load-secrets.mjs` that runs as PID 1 inside `auth`, `backend`, and `orchestrator`. At boot, it reads that container's read-only `0400` Vault badge, fetches only its own drawer, logs only the count of secrets — never values — and spawns the real app with secrets injected strictly into the child's private memory. That way `docker inspect` shows zero secrets, and none of our services depend on a Vault SDK because they just read standard `process.env`.

---

### Slide 5 — Registration & Login: Argon2id and Defeating the Stopwatch

At signup, a strict alphanumeric regex blocks XSS payloads from entering usernames, a 128-character password cap stops hasher DoS attacks, emails are lowercased, and PostgreSQL's `UNIQUE` index handles concurrent duplicates safely with a 409. For passwords, I chose Argon2id — OWASP's top recommendation — forcing 64 megabytes of RAM, 3 passes, and 4 lanes with a unique salt per user, because fast hashes like SHA-256 let GPUs guess billions of passwords per second. At login, I also killed a subtle timing leak: if a user does not exist — or signed up via Google with no password — failing in 3 milliseconds would reveal which emails exist. So I pre-compute one dummy Argon2id hash at startup and verify against it whenever no hash exists, making every failed login take the exact same 80 milliseconds.

---

### Slide 6 — Dual-Token Sessions: RAM JWTs, Fortress Cookies & Atomic Rotation

I never store a long-lived JWT in `localStorage`, where one XSS bug hands an attacker a week of access. Instead, I built a dual-token system with `@fastify/jwt` and `@fastify/cookie`. First, a 15-minute Access JWT — pinned to `HS256` on sign and verify to block the `"alg": "none"` attack — lives only in React's JavaScript RAM. Second, a 7-day 512-bit random Refresh Token sits inside an `HttpOnly`, `Secure`, `SameSite=Strict` cookie scoped only to `/api/auth`, with only its SHA-256 hash stored in PostgreSQL — because 512 random bits cannot be brute-forced, keeping refresh instant while making a leaked database useless. On page reload, a single atomic SQL `UPDATE ... RETURNING` locks and revokes the old token in one step, defeating concurrent replay races.

---

### Slide 7 — Microservice Trust & Global RBAC: Zero-Second Revocation

Because our backend never holds `JWT_SECRET`, its NestJS guard verifies users through my internal `/internal/verify` route, which Nginx completely hides from the internet. I made a deliberate security choice here: first I verify the HS256 signature in RAM so forged traffic never touches PostgreSQL, then I run one fast primary-key lookup on `auth.users`. Why? Because pure stateless JWTs leave a 15-minute window where a deleted or demoted user can keep acting as an admin — my live check cuts revocation to zero seconds. The exact same live check protects my Global RBAC admin routes, paired with anti-lockout guards that stop admins from demoting or deleting themselves or the last remaining admin. Bootstrapping the first admin via Vault's `ADMIN_BOOTSTRAP_EMAIL` avoids hardcoded passwords, and `ON DELETE CASCADE` wipes every session and OAuth link instantly on delete.

---

### Slide 8 — Google OAuth 2.0: Seven Hops Across Two Roads

I built Google OAuth 2.0 by hand with Node's native `fetch` and `node:crypto` instead of a black-box library, designed around two clear roads: Public Browser Street and Private Docker Back-Alley. On the browser road, `GOOGLE_CLIENT_SECRET` and SyncSpace tokens never touch the URL. I store a random 32-byte `state` in an `HttpOnly` `SameSite=Lax` cookie — `Lax`, not `Strict`, because it must survive Google's cross-site redirect back — then immediately burn it on callback and verify it with `crypto.timingSafeEqual` against Login-CSRF. Privately inside Docker, I trade the 60-second code and client secret for Google's temporary token, fetch the profile, and require `email_verified === true` to block non-Gmail account takeover. Finally, I resolve the user in three PostgreSQL branches — immutable Google `sub` first, race-safe `ON CONFLICT` email link second, or a new passwordless account third — before setting our `SameSite=Strict` refresh cookie and redirecting cleanly to `/home`.

---

### Slide 9 — Perimeter Defense & Live Proof

Everything sits behind Nginx and ModSecurity WAF so secrets never leak even into our own logs. Nginx enforces HTTPS, rate-limits only `/login` and `/register` at 20 requests per minute without throttling `/refresh`, logs `$uri` without query strings so OAuth codes never hit Elasticsearch, and skips headers and bodies in ModSecurity audit logs so passwords and cookies never touch disk. If a compromised backend tries to read Auth's Vault drawer, Vault rejects it with HTTP 403 and logs the attempt with HMAC-hashed tokens; and if Vault restarts, it wipes its memory and seals itself automatically. None of this is just theory — I can prove zero secrets in `docker inspect`, a live Vault 403 rejection, and the audit log on my terminal in 30 seconds, and I am ready for your questions.
