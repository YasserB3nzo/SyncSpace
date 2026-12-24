### 2. Ayman Abourizq (`aabouriz`) — Auth & Vault
1. Why did you choose Argon2id over bcrypt, and how do you protect login against timing and user-enumeration attacks?
part 1: Argon2id is newer, and it is currently the top 1 recomondation for encrypting passwords.
part 2: I run argon2id against a dummy hash if the user is not exists the attacker will not know

2. How does your refresh-token rotation work, and why store it in an `HttpOnly` cookie instead of `localStorage`?
it is a random 512bit hash (sha256), when a client refresh I delete the old cookie, create a new one and also create a new JWT,
I only delete the cookie from browser, I keep it in my DB and set revoked to NOW, so I can know if a cookie is reused,
if a user got deleted I delete all his cookies from my db.
storing the cookie in local storage (frontend RAM), means if some attacker found an XSS bug in our website he could steal users cookies from other users,
just by injecting scripts. if local storage soes not mean frontend RAM, the the answer is to prevent the JS from reading cookies from the browser,
this means if an evel website tries to read all my cookies it wouldn't be able if we made the cookie HttpOnly.

3. Why do you verify users against the database on every auth check instead of relying purely on stateless JWTs?
JWTs are valid for 15 min, meaning if I delete a user or demote it from Adminity he still can perform actions using his JWT for 15 min or less!
the database is the up to date truth!

4. How did you protect the Google OAuth 2.0 flow against CSRF and unverified-email account takeover?
the question means:
Eve clicks continue with google, clicks allow, and then take the redirection link url sent from google before it reaches my server,
and give that link to alice, when alice clicks the link what my server will see is a user wanting to connect his google account with his current one,
but here alice will connect her account with Eve gmail without knowing at all!
I protect that by generating an oauth state cookie! this way when alice clicks on Eve link it will not work,
because the link has Eve's state cookie in the querry, but alice has not this cookie in her browser.
and for unverified-email account takeover, you mean that eve will add alice's email into google and try continue with google using it,
that's the hyjacking. I check if google's respons has emailVerified=true

5. How did you prevent privilege escalation, self-lockout, and deleting the last admin in your RBAC endpoints?
I do that explicitly in my code, a user cannot upgrade his role, an admin cannot demote himself, and if adminsCount <= 1 you cannot delete the last one.

6. Why do you load Vault secrets into memory at startup instead of passing them through `.env` or Compose environment variables?
then what are we using vault for? we hide our secrets in ram so no one on the host can inspect them, so they do not leak someday by mistake,
the ram is a hard place to inspect!

7. What are the security risks of local Vault auto-unseal and disabled `mlock`, and how would you harden them in production?
the auto unseal would keep vault unsealed 24/7 and keep the unseal key loaded on a container ready to be attacked one day somehow 24/7
if a crash happened or something mysterious that caused vault to restart we wouldn't even notice.
disabled mlock cause the kernel to take our master key from vault's RAM and put it 

8. How would you detect and respond to refresh-token theft or replay if an attacker reuses an already-rotated cookie in production?
9. Why did you choose symmetric `HS256` JWT signing instead of asymmetric `RS256`/`EdDSA`, and how would you rotate `JWT_SECRET` without logging everyone out?
10. How do you clean up expired and revoked refresh tokens so `auth.refresh_tokens` does not grow unbounded in production?
11. Why did you isolate authentication in its own Fastify microservice and PostgreSQL schema instead of keeping it inside the NestJS backend?
12. How do you protect `/internal/verify` and Swagger `/docs` from being exposed to the internet or abused by another compromised container?
13. What happens in production if Vault seals itself or restarts, and how are periodic service tokens renewed before they expire?
14. Why does your Google OAuth flow use `SameSite=Lax` for the state cookie while using `SameSite=Strict` for the refresh cookie?
15. How do you protect against concurrency races if two admins try to demote or delete each other at the exact same time?
16. How do you protect Argon2id login endpoints from CPU and memory denial-of-service attacks under heavy concurrent traffic?
17. What happens if an admin deletes or demotes a user in `auth` while `backend` still holds their data or live WebSockets—how do you guarantee consistency?
18. How do you protect OAuth token exchange and `ADMIN_BOOTSTRAP_EMAIL` from misconfiguration, secret leakage in logs, or account-linking abuse?
19. How do you handle database connection pooling, schema migrations, and graceful shutdown so in-flight logins don't fail during deployments?
20. How would you add 2FA, password resets, or "log out all devices" without breaking your current token and session architecture?
