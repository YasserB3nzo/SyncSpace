# Practice: Adding ONE Single `SUPER_ADMIN` (Every Single Line & Word Explained)

> **Goal:** Fix the exact hole the jury found: right now, if the first `ADMIN` promotes a helper to `ADMIN`, that new `ADMIN` can immediately delete or demote the founder and take over the project!
>
> **Ironclad Rule:** There will be **STRICTLY ONE SINGLE `SUPER_ADMIN`** — the very first admin created! **Zero possibility** to promote or create a second `SUPER_ADMIN`, enforced at **3 separate layers**:
> 1. **PostgreSQL Database:** Partial `UNIQUE INDEX` physically forbids a 2nd `SUPER_ADMIN` row.
> 2. **Fastify AJV Schema:** `PATCH` only accepts `enum: ['USER', 'ADMIN']` — sending `'SUPER_ADMIN'` is rejected with `400` before your handler even runs!
> 3. **Admin UI:** The role dropdown only offers `User` and `Admin` — never `Super Admin`.
>
> **How to use this file:** I did **not** touch your source files. Every single step shows the **exact lines to write**, followed immediately by a **line-by-line, word-by-word explanation** so you can type every line yourself by hand and defend every single character!

---

## 0. The Exact Permission Rules (Keep This Table in Front of You)

| Action | `USER` | `ADMIN` (Helper) | `SUPER_ADMIN` (The One Owner) |
| :--- | :---: | :---: | :---: |
| Open `/rbac/admin/users` (`GET`) | `403` | `200` (Allowed) | `200` (Allowed) |
| Edit own `username` / `displayName` | — | `200` (Allowed) | `200` (Allowed) |
| Change own `globalRole` | — | **`400` Blocked** | **`400` Blocked** |
| Edit or delete a regular `USER` | `403` | `200` (Allowed) | `200` (Allowed) |
| Promote/demote someone between `USER` ↔ `ADMIN` | `403` | **`403` Blocked** | `200` (Allowed) |
| Edit or delete an `ADMIN` | `403` | **`403` Blocked** | `200` (Allowed) |
| Promote ANYONE to `SUPER_ADMIN` | `400` | **`400` Blocked (AJV)** | **`400` Blocked (AJV — Impossible!)** |
| Demote or delete the `SUPER_ADMIN` | `403` | **`403` Blocked** | **`400` Blocked (Impossible!)** |

### Complete File Checklist
- **Part 1 — Your Auth Service (6 files — core logic):**
  1. `services/auth/src/migrations/001_init_auth_schema.sql`
  2. `services/auth/src/routes/auth.js`
  3. `services/auth/src/routes/oauth.js`
  4. `services/auth/src/hooks/auth.js`
  5. `services/auth/src/routes/rbac.js`
  6. `scripts/create-local-admin.mjs`
- **Part 2 — Integration Wiring (so Backend & Frontend recognize `SUPER_ADMIN` instead of treating it as `USER`!):**
  7. `services/backend/src/common/types/authenticated-user.type.ts`
  8. `services/backend/src/common/auth/verify-token.ts`
  9. `services/backend/src/users/users.controller.ts`
  10. `services/backend/src/rooms/rooms.controller.ts`
  11. `services/backend/src/common/guards/room-role.guard.ts`
  12. `services/frontend/src/api/client.ts` & `services/frontend/src/data/types.ts`
  13. `services/frontend/src/components/AppNav.tsx` & `services/frontend/src/auth/RequireAuth.tsx`
  14. `services/frontend/src/Pages/AdminUsers.tsx`

---

# PART 1 — YOUR CORE AUTH SERVICE (`services/auth/`)

---

## Step 1 — `services/auth/src/migrations/001_init_auth_schema.sql`

Open `services/auth/src/migrations/001_init_auth_schema.sql` (lines 3–15).

### What you currently have (lines 3–14):
```sql
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'global_role' AND n.nspname = 'auth'
  ) THEN
    CREATE TYPE auth.global_role AS ENUM ('USER', 'ADMIN');
  END IF;
END
$$;
```

### Replace lines 3–14 with this:
```sql
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'global_role' AND n.nspname = 'auth'
  ) THEN
    CREATE TYPE auth.global_role AS ENUM ('USER', 'ADMIN', 'SUPER_ADMIN');
  END IF;
END
$$;

ALTER TYPE auth.global_role ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';
```

### And at the VERY BOTTOM of `001_init_auth_schema.sql` (after line 51), add this Partial Unique Index:
```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_super_admin
  ON auth.users (global_role)
  WHERE global_role = 'SUPER_ADMIN';
```

### Every Single Line & Word Explained

1. **`CREATE TYPE auth.global_role AS ENUM ('USER', 'ADMIN', 'SUPER_ADMIN');`**
   - `CREATE TYPE`: SQL command to define a brand-new custom data type in PostgreSQL.
   - `auth.global_role`: creates the type inside your isolated `auth` schema, named `global_role`.
   - `AS ENUM (...)`: makes it an **enumeration** — PostgreSQL physically rejects any string that is NOT in this exact list (`'USER'`, `'ADMIN'`, `'SUPER_ADMIN'`). Even if a buggy query tried to insert `'HACKER'`, PostgreSQL itself refuses it!
   - `'SUPER_ADMIN'`: our new 3rd allowed role value for a **brand-new empty database**.

2. **`ALTER TYPE auth.global_role ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';`**
   - **Why do we NEED this second line?** Imagine your Docker volume `postgres_data` already existed from yesterday. When `auth` restarts and runs `001_init_auth_schema.sql`, the `IF NOT EXISTS (...)` check sees that `auth.global_role` **already exists** (with only `'USER'` and `'ADMIN'`), so it **skips** `CREATE TYPE`! Without `ALTER TYPE`, trying to insert `'SUPER_ADMIN'` into an existing DB would crash with `invalid input value for enum auth.global_role: "SUPER_ADMIN"`!
   - `ALTER TYPE`: SQL command that modifies an existing custom type.
   - `auth.global_role`: the exact existing enum type we are modifying.
   - `ADD VALUE`: tells PostgreSQL to append one new allowed string to that enum.
   - `IF NOT EXISTS`: **makes this line 100% idempotent (safe to run on every restart!)** — if `'SUPER_ADMIN'` is already inside the enum, PostgreSQL silently does nothing instead of throwing a duplicate-value error.
   - `'SUPER_ADMIN'`: the exact string value being added.
   - `;`: terminates the SQL statement.

3. **`CREATE UNIQUE INDEX IF NOT EXISTS idx_single_super_admin ON auth.users (global_role) WHERE global_role = 'SUPER_ADMIN';`**
   - **THIS IS A POSTGRESQL PARTIAL UNIQUE INDEX — THE DATABASE-LEVEL LOCK!**
   - `CREATE UNIQUE INDEX`: creates an index where duplicate values are **physically forbidden** by PostgreSQL.
   - `IF NOT EXISTS`: idempotent — safe to run on every server boot without error.
   - `idx_single_super_admin`: the name of our unique index.
   - `ON auth.users (global_role)`: indexes the `global_role` column of the `auth.users` table.
   - `WHERE global_role = 'SUPER_ADMIN'`: the **"partial"** filter! PostgreSQL ONLY inserts rows with `global_role = 'SUPER_ADMIN'` into this unique index — it completely ignores `'USER'` and `'ADMIN'` rows!
   - **Result:** You can have **1,000,000 `'USER'`s** and **100 `'ADMIN'`s**, because they are NOT in this index — **but the moment ANY code, race condition, or SQL script tries to create a 2nd row with `global_role = 'SUPER_ADMIN'`, PostgreSQL sees `'SUPER_ADMIN'` is already in `idx_single_super_admin` and rejects it with error `23505`!**

---

## Step 2 — `services/auth/src/routes/auth.js`

Open `services/auth/src/routes/auth.js` (lines 94–97, inside `POST /auth/register`).

### What you currently have (lines 94–97):
```js
      const globalRole =
        fastify.config.adminBootstrapEmail && email === fastify.config.adminBootstrapEmail
          ? 'ADMIN'
          : 'USER';
```

### Replace lines 94–97 with this:
```js
      let globalRole = 'USER';
      if (fastify.config.adminBootstrapEmail && email === fastify.config.adminBootstrapEmail) {
        const superAdminExists = await fastify.db.query(
          "SELECT 1 FROM auth.users WHERE global_role = 'SUPER_ADMIN' LIMIT 1",
        );
        if (superAdminExists.rows.length === 0) {
          globalRole = 'SUPER_ADMIN';
        }
      }
```

### Every Single Line & Word Explained

1. `let globalRole = 'USER';`
   - `let`: declares a variable we may update inside the `if` block below.
   - Defaults safely to `'USER'` for everyone!
2. `if (fastify.config.adminBootstrapEmail && email === fastify.config.adminBootstrapEmail) {`
   - `fastify.config.adminBootstrapEmail`: reads the lowercased bootstrap email loaded from Vault (`secret/data/auth`), or `null` if unset.
   - `&&`: logical AND — guarantees `adminBootstrapEmail` is NOT `null`/empty before comparing.
   - `email === fastify.config.adminBootstrapEmail`: strict equality comparing the registering user's lowercased email against Vault's bootstrap email.
3. `const superAdminExists = await fastify.db.query("SELECT 1 FROM auth.users WHERE global_role = 'SUPER_ADMIN' LIMIT 1");`
   - **Why check this?** Suppose a `SUPER_ADMIN` was ALREADY created earlier, and later someone edits `ADMIN_BOOTSTRAP_EMAIL` in `.env` to a different email and registers!
   - `SELECT 1`: asks PostgreSQL only *"does at least one matching row exist?"* (doesn't waste bandwidth fetching user columns!).
   - `WHERE global_role = 'SUPER_ADMIN' LIMIT 1`: stops scanning the instant it finds 1 `SUPER_ADMIN`.
4. `if (superAdminExists.rows.length === 0) { globalRole = 'SUPER_ADMIN'; }`
   - `superAdminExists.rows.length === 0`: true ONLY if **ZERO** `SUPER_ADMIN` accounts exist in the entire database yet!
   - Only then does the very first admin become `'SUPER_ADMIN'`. If one already exists, `globalRole` stays `'USER'`!
   - *(And even if two requests raced at the exact same millisecond, Step 1's `idx_single_super_admin` unique index still guarantees PostgreSQL only lets ONE succeed!)*

---

## Step 3 — `services/auth/src/routes/oauth.js`

Open `services/auth/src/routes/oauth.js` (lines 133–136, inside `findOrCreateGoogleUser()`).

### What you currently have (lines 133–136):
```js
  const globalRole =
    config.adminBootstrapEmail && profile.email === config.adminBootstrapEmail
      ? 'ADMIN'
      : 'USER';
```

### Replace lines 133–136 with this:
```js
  let globalRole = 'USER';
  if (config.adminBootstrapEmail && profile.email === config.adminBootstrapEmail) {
    const superAdminExists = await db.query(
      "SELECT 1 FROM auth.users WHERE global_role = 'SUPER_ADMIN' LIMIT 1",
    );
    if (superAdminExists.rows.length === 0) {
      globalRole = 'SUPER_ADMIN';
    }
  }
```

### Every Single Line & Word Explained

- Exact same single-`SUPER_ADMIN` logic as Step 2, using `config` and `db` (which are the parameter names passed into `findOrCreateGoogleUser(db, config, profile)`!).
- Guarantees that if the founder signs up first via **"Continue with Google"**, they become the one and only `'SUPER_ADMIN'`; if a `SUPER_ADMIN` already exists, nobody else can ever become `'SUPER_ADMIN'` via Google either!

---

## Step 4 — `services/auth/src/hooks/auth.js`

Open `services/auth/src/hooks/auth.js` (lines 24–40).

### What you currently have (lines 24–39):
```js
  fastify.decorate('requireAdmin', async (request, reply) => {
    const result = await fastify.db.query(
      'SELECT global_role FROM auth.users WHERE id = $1',
      [request.user.sub],
    );

    const user = result.rows[0];

    if (!user) {
      return reply.code(401).send({ error: 'User account no longer exists' });
    }

    if (user.global_role !== 'ADMIN') {
      return reply.code(403).send({ error: 'Admin privileges required' });
    }
  });
```

### Replace lines 24–39 with this:
```js
  fastify.decorate('requireAdmin', async (request, reply) => {
    const result = await fastify.db.query(
      'SELECT global_role FROM auth.users WHERE id = $1',
      [request.user.sub],
    );

    const user = result.rows[0];

    if (!user) {
      return reply.code(401).send({ error: 'User account no longer exists' });
    }

    if (user.global_role !== 'ADMIN' && user.global_role !== 'SUPER_ADMIN') {
      return reply.code(403).send({ error: 'Admin privileges required' });
    }

    request.callerRole = user.global_role;
  });
```

### Every Single Line & Word Explained

1. `fastify.decorate('requireAdmin', async (request, reply) => {`
   - `fastify.decorate(name, value)`: attaches a reusable property/function directly onto the `fastify` instance so any route can use `preHandler: [fastify.authenticate, fastify.requireAdmin]`. (Remember `export default fp(authPlugin)` at line 42 makes this visible across all route files!)
   - `async (request, reply) =>`: an asynchronous Fastify `preHandler` hook receiving the incoming HTTP `request` and outgoing `reply`.

2. `const result = await fastify.db.query(`
   - `await`: pauses this function until PostgreSQL responds (without blocking Node's event loop!).
   - `fastify.db.query(sql, params)`: executes a parameterized query through our `pg.Pool`.

3. `'SELECT global_role FROM auth.users WHERE id = $1',`
   - `SELECT global_role`: fetches ONLY the single live role column we need (fast, minimal bytes).
   - `FROM auth.users`: queries your isolated `auth` schema's `users` table — the live source of truth (never trusting a potentially stale JWT `role` claim!).
   - `WHERE id = $1`: filters by the user's primary-key UUID using placeholder `$1` (0% SQL injection risk).

4. `[request.user.sub],`
   - `[...]`: the array of parameter values bound to `$1`.
   - `request.user`: populated automatically by `fastify.authenticate` (which ran right before `requireAdmin` and called `request.jwtVerify()`).
   - `.sub`: the JWT "subject" claim containing the logged-in user's UUID.

5. `const user = result.rows[0];`
   - `result.rows`: array of matching rows returned by `pg` (either 0 rows or 1 row because `id` is a `PRIMARY KEY`).
   - `[0]`: grabs the first row object (e.g. `{ global_role: 'SUPER_ADMIN' }`), or `undefined` if the user was deleted.

6. `if (!user) { return reply.code(401).send({ error: 'User account no longer exists' }); }`
   - `!user`: true when `user` is `undefined` (the caller's account was deleted from the DB while their 15m JWT was still alive).
   - `return reply.code(401).send(...)`: immediately stops the request with HTTP `401 Unauthorized` so the route handler NEVER runs.

7. `if (user.global_role !== 'ADMIN' && user.global_role !== 'SUPER_ADMIN') {`
   - **Why `&&` (AND), NOT `||` (OR)?** Classic logic check! Suppose `user.global_role` is `'SUPER_ADMIN'`:
     - `user.global_role !== 'ADMIN'` is `true`
     - `user.global_role !== 'SUPER_ADMIN'` is `false`
     - `true && false` is **`false`** → allowed through!
     - If you accidentally wrote `||`, `true || false` would be `true` and it would block EVERYBODY!
   - If the caller is `'USER'`: both parts are `true` → `true && true` is `true` → enters the `if` and returns `403 Forbidden`!

8. `return reply.code(403).send({ error: 'Admin privileges required' });`
   - `403 Forbidden`: means *"We know who you are (valid JWT), but your role is not allowed to enter this admin area."*

9. **`request.callerRole = user.global_role;`**
   - **Why add this line?** Inside `routes/rbac.js` (`PATCH` and `DELETE`), we MUST know whether the caller is a regular `'ADMIN'` or a `'SUPER_ADMIN'` so we can enforce the hierarchy!
   - Instead of trusting `request.user.role` (which came from the JWT and could be stale!) OR running a duplicate `SELECT` inside `rbac.js`, we attach the **freshly queried database value** (`'ADMIN'` or `'SUPER_ADMIN'`) directly onto `request.callerRole`!
   - When the hook finishes without returning a reply, Fastify moves straight into the route handler where `request.callerRole` is guaranteed to be the exact live role!

---

## Step 5 — `services/auth/src/routes/rbac.js` (THE HEART OF SINGLE `SUPER_ADMIN`!)

Open `services/auth/src/routes/rbac.js`. Because there is strictly **ONE** `SUPER_ADMIN` and nobody can ever demote or delete them, this file gets **even cleaner and shorter**! We will update **3 parts**:
1. **DELETE** `countAdmins` completely (lines 32–37)
2. Upgrade `PATCH /rbac/admin/users/:userId` (lines 74–148)
3. Upgrade `DELETE /rbac/admin/users/:userId` (lines 150–201)

*(Notice `GET /rbac/admin/users` at lines 40–72 does NOT need any change! Both `ADMIN` and `SUPER_ADMIN` pass `requireAdmin` and can view the user list.)*

---

### Step 5A — Delete `countAdmins` (lines 32–37)

Delete lines 32–37 completely:
```js
// DELETE THESE 6 LINES:
async function countAdmins(db) {
  const result = await db.query(
    "SELECT COUNT(*)::int AS total FROM auth.users WHERE global_role = 'ADMIN'",
  );
  return result.rows[0].total;
}
```

#### Why do we delete it?
- Before, any `ADMIN` could demote/delete another `ADMIN`, so we had to count admins to make sure the count never hit `0`.
- Now, there is **strictly ONE `SUPER_ADMIN`** and **ZERO API routes can ever demote or delete the `SUPER_ADMIN`!** Having `0` helper `ADMIN`s is totally fine (the `SUPER_ADMIN` still owns everything), and the single `SUPER_ADMIN` can NEVER be removed or demoted — so counting admins is completely unnecessary!

---

### Step 5B — Upgrade `PATCH /rbac/admin/users/:userId` (lines 74–148)

#### Replace lines 74–148 with this exact code:
```js
  fastify.patch(
    '/rbac/admin/users/:userId',
    {
      preHandler: [fastify.authenticate, fastify.requireAdmin],
      schema: {
        tags: ['RBAC (Admin)'],
        summary: 'Edit a user profile or change their globalRole (Admin / Super Admin)',
        security: [{ bearerAuth: [] }],
        params: userIdParamsSchema,
        body: {
          type: 'object',
          additionalProperties: false,
          minProperties: 1,
          properties: {
            username: { type: 'string', minLength: 3, maxLength: 32, pattern: '^[a-zA-Z0-9_]+$' },
            displayName: { type: 'string', minLength: 1, maxLength: 100 },
            globalRole: { type: 'string', enum: ['USER', 'ADMIN'] },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              user: publicUserSchema,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { userId } = request.params;
      const callerRole = request.callerRole;
      const newUsername = request.body.username?.trim() ?? null;
      const newDisplayName = request.body.displayName?.trim() || null;
      const newRole = request.body.globalRole ?? null;

      if (userId === request.user.sub && newRole !== null && newRole !== callerRole) {
        return reply.code(400).send({ error: 'Admins cannot change their own role' });
      }

      const existingResult = await fastify.db.query(
        'SELECT id, global_role FROM auth.users WHERE id = $1',
        [userId],
      );
      const targetUser = existingResult.rows[0];
      if (!targetUser) {
        return reply.code(404).send({ error: 'User not found' });
      }

      if (targetUser.global_role === 'SUPER_ADMIN' && userId !== request.user.sub) {
        return reply.code(403).send({ error: 'Only the super admin can modify their own account' });
      }

      if (targetUser.global_role === 'SUPER_ADMIN' && newRole !== null) {
        return reply.code(400).send({ error: 'The super admin role cannot be changed' });
      }

      if (userId !== request.user.sub && callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER') {
        return reply.code(403).send({ error: 'Only the super admin can modify an admin' });
      }

      if (newRole !== null && newRole !== targetUser.global_role && callerRole !== 'SUPER_ADMIN') {
        return reply.code(403).send({ error: 'Only the super admin can change user roles' });
      }

      try {
        const updated = await fastify.db.query(
          `UPDATE auth.users
          SET username = COALESCE($1, username),
            display_name = COALESCE($2, display_name),
            global_role = COALESCE($3, global_role),
            updated_at = NOW()
          WHERE id = $4
          RETURNING id, username, email, display_name, global_role, created_at`,
          [newUsername, newDisplayName, newRole, userId],
        );

        return reply.code(200).send({ user: toPublicUser(updated.rows[0]) });
      } catch (err) {
        if (err.code === '23505') {
          return reply.code(409).send({ error: 'Username already exists' });
        }
        throw err;
      }
    },
  );
```

#### Every Single Line & Word Explained (PATCH)

1. **`globalRole: { type: 'string', enum: ['USER', 'ADMIN'] },`**
   - **LOOK CLOSELY AT `enum: ['USER', 'ADMIN']` — `'SUPER_ADMIN'` IS INTENTIONALLY NOT IN THIS LIST!**
   - `type: 'string'`: AJV verifies the field is a string.
   - `enum: ['USER', 'ADMIN']`: AJV ONLY allows `'USER'` or `'ADMIN'`. If ANYONE — even the `SUPER_ADMIN` themselves — tries to send `"globalRole": "SUPER_ADMIN"`, Fastify's AJV validator immediately rejects it with **`400 Bad Request`** BEFORE your handler even runs! **Zero API path exists to ever create a second `SUPER_ADMIN`!**

2. **`const { userId } = request.params;`**
   - Object destructuring: pulls `request.params.userId` (the `:userId` UUID from the URL, already validated by `userIdParamsSchema`) into a local constant `userId`.

3. **`const callerRole = request.callerRole;`**
   - Reads the caller's **live DB role** (`'ADMIN'` or `'SUPER_ADMIN'`) that `fastify.requireAdmin` attached in Step 4.

4. **`const newUsername = request.body.username?.trim() ?? null;`**
   - `?.trim()`: optional chaining — returns `undefined` safely if `username` was not sent, or trims spaces if it was.
   - `?? null`: nullish coalescing — turns `undefined` into SQL `null` so `COALESCE($1, username)` leaves the old username untouched.

5. **`const newDisplayName = request.body.displayName?.trim() || null;`**
   - Uses `|| null` (NOT `?? null`) so a spaces-only string `"   "` trims to `""` and becomes `null` instead of wiping the user's display name blank!

6. **`const newRole = request.body.globalRole ?? null;`**
   - Holds `'USER'`, `'ADMIN'`, or `null` if `globalRole` was omitted from the request body.

7. **Guard #1 — Blocking Self Role-Change:**
   ```js
   if (userId === request.user.sub && newRole !== null && newRole !== callerRole) {
     return reply.code(400).send({ error: 'Admins cannot change their own role' });
   }
   ```
   - `userId === request.user.sub`: true ONLY when the caller is editing **their own account**.
   - `newRole !== null && newRole !== callerRole`: true if they tried to change their role (e.g. `SUPER_ADMIN` trying to set themselves to `'USER'` or `'ADMIN'`, or `ADMIN` trying to demote themselves to `'USER'`).
   - Still ALLOWS editing their own `username` or `displayName`!

8. **Fetch Target User:**
   ```js
   const existingResult = await fastify.db.query(
     'SELECT id, global_role FROM auth.users WHERE id = $1',
     [userId],
   );
   const targetUser = existingResult.rows[0];
   if (!targetUser) {
     return reply.code(404).send({ error: 'User not found' });
   }
   ```
   - Looks up the target's live `id` and `global_role` in `auth.users`. Missing UUID → `404 User not found`.

9. **Guard #2 — Nobody Else Can EVER Modify the `SUPER_ADMIN`:**
   ```js
   if (targetUser.global_role === 'SUPER_ADMIN' && userId !== request.user.sub) {
     return reply.code(403).send({ error: 'Only the super admin can modify their own account' });
   }
   ```
   - `targetUser.global_role === 'SUPER_ADMIN'`: true if the target row is the single `SUPER_ADMIN`.
   - `userId !== request.user.sub`: true if someone ELSE (like a helper `ADMIN`) sent this request.
   - Immediately rejects with **`403 Forbidden`**!

10. **Guard #3 — The `SUPER_ADMIN` Role Can NEVER Be Changed:**
    ```js
    if (targetUser.global_role === 'SUPER_ADMIN' && newRole !== null) {
      return reply.code(400).send({ error: 'The super admin role cannot be changed' });
    }
    ```
    - Defense-in-depth check: because AJV only allows `'USER'` or `'ADMIN'`, ANY non-null `newRole` on the `SUPER_ADMIN` would demote them → blocked with **`400 Bad Request`**!

11. **Guard #4 — Regular `ADMIN` Cannot Modify Another `ADMIN`:**
    ```js
    if (userId !== request.user.sub && callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER') {
      return reply.code(403).send({ error: 'Only the super admin can modify an admin' });
    }
    ```
    - `userId !== request.user.sub`: allows an `ADMIN` to edit their own `displayName`.
    - `callerRole !== 'SUPER_ADMIN'`: caller is only a helper `'ADMIN'`.
    - `targetUser.global_role !== 'USER'`: target is another `'ADMIN'`.
    - Result: **`403 Forbidden`**! Only the single `SUPER_ADMIN` can edit helper `ADMIN`s!

12. **Guard #5 — ONLY the `SUPER_ADMIN` Can Promote/Demote Roles (`USER` ↔ `ADMIN`):**
    ```js
    if (newRole !== null && newRole !== targetUser.global_role && callerRole !== 'SUPER_ADMIN') {
      return reply.code(403).send({ error: 'Only the super admin can change user roles' });
    }
    ```
    - **`newRole !== targetUser.global_role`**: why check `!== targetUser.global_role`?
      - If helper `ADMIN` Bob edits regular `USER` Alice's `displayName` and the form resends `globalRole: 'USER'`, `'USER' !== 'USER'` is `false` → allowed!
      - If helper `ADMIN` Bob tries to promote Alice to `'ADMIN'`, `'ADMIN' !== 'USER'` is `true` AND `callerRole !== 'SUPER_ADMIN'` is `true` → **`403 Forbidden`**!

13. **Atomic Partial Update (`COALESCE`) & Duplicate Username (`23505`):**
    ```js
    SET username = COALESCE($1, username),
      display_name = COALESCE($2, display_name),
      global_role = COALESCE($3, global_role),
      updated_at = NOW()
    WHERE id = $4
    RETURNING id, username, email, display_name, global_role, created_at
    ```
    - `COALESCE($1, username)`: returns the first non-NULL value (keeps old value when parameter is `null`).
    - `updated_at = NOW()`: stamps current UTC timestamp.
    - `RETURNING ...`: returns updated row without `password_hash`.
    - `err.code === '23505'`: duplicate username → `409 Conflict`.

---

### Step 5C — Upgrade `DELETE /rbac/admin/users/:userId` (lines 150–201)

#### Replace lines 150–201 with this exact code:
```js
  fastify.delete(
    '/rbac/admin/users/:userId',
    {
      preHandler: [fastify.authenticate, fastify.requireAdmin],
      schema: {
        tags: ['RBAC (Admin)'],
        summary: 'Delete a user account and cascade-revoke all sessions (Admin / Super Admin)',
        security: [{ bearerAuth: [] }],
        params: userIdParamsSchema,
        response: {
          200: {
            type: 'object',
            properties: {
              message: { type: 'string' },
              deletedUserId: { type: 'string' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { userId } = request.params;
      const callerRole = request.callerRole;

      if (userId === request.user.sub) {
        return reply.code(400).send({ error: 'Admins cannot delete their own account' });
      }

      const existingResult = await fastify.db.query(
        'SELECT id, global_role FROM auth.users WHERE id = $1',
        [userId],
      );
      const targetUser = existingResult.rows[0];
      if (!targetUser) {
        return reply.code(404).send({ error: 'User not found' });
      }

      if (targetUser.global_role === 'SUPER_ADMIN') {
        return reply.code(403).send({ error: 'The super admin account cannot be deleted' });
      }

      if (callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER') {
        return reply.code(403).send({ error: 'Only the super admin can delete an admin' });
      }

      await fastify.db.query('DELETE FROM auth.users WHERE id = $1', [userId]);

      return reply.code(200).send({
        message: 'User deleted',
        deletedUserId: userId,
      });
    },
  );
```

#### Every Single Line & Word Explained (DELETE)

1. `const { userId } = request.params;` — grabs the target UUID from the URL.
2. `const callerRole = request.callerRole;` — reads the caller's live DB role (`'ADMIN'` or `'SUPER_ADMIN'`) set by `requireAdmin`.
3. `if (userId === request.user.sub)` → **`400`**: nobody can delete their own account.
4. `const targetUser = existingResult.rows[0]; if (!targetUser)` → **`404`**: target doesn't exist.
5. **`if (targetUser.global_role === 'SUPER_ADMIN') { return reply.code(403).send({ error: 'The super admin account cannot be deleted' }); }`**
   - **UNCONDITIONAL SHIELD:** The single `SUPER_ADMIN` can **NEVER** be deleted by anyone through the API!
   - Stops the jury's exact attack: a newly promoted helper `ADMIN` trying `DELETE /api/rbac/admin/users/<superAdminId>` hits **`403 Forbidden`**!
6. **`if (callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER')`**
   - Blocks a helper `ADMIN` from deleting another helper `ADMIN` (**`403 Forbidden`**).
   - Still allows a helper `ADMIN` to delete regular `'USER'` accounts, and allows the `SUPER_ADMIN` to delete any `'ADMIN'` or `'USER'`!
7. `await fastify.db.query('DELETE FROM auth.users WHERE id = $1', [userId]);`
   - Deletes the user row, and `ON DELETE CASCADE` automatically wipes all their rows in `auth.refresh_tokens` and `auth.oauth_accounts`.

---

## Step 6 — `scripts/create-local-admin.mjs`

Open `scripts/create-local-admin.mjs` (lines 12–29).

### Replace the `try { ... }` block (lines 13–26) with this:
```js
try {
  const existingSuper = await db.query(
    "SELECT username, email FROM auth.users WHERE global_role = 'SUPER_ADMIN' LIMIT 1",
  );
  if (existingSuper.rows.length > 0 && existingSuper.rows[0].email !== email) {
    throw new Error(`A super admin already exists (${existingSuper.rows[0].username}).`);
  }

  const account = await db.query(
    `INSERT INTO auth.users (username, email, password_hash, display_name, global_role)
     VALUES ($1, $2, $3, $4, 'SUPER_ADMIN')
     ON CONFLICT (username) DO UPDATE
     SET password_hash = EXCLUDED.password_hash, global_role = 'SUPER_ADMIN', updated_at = NOW()
     WHERE auth.users.email = EXCLUDED.email
     RETURNING username`,
    [username, email, await hashPassword(password), username],
  );
  if (account.rowCount === 0) {
    throw new Error('Username admin already belongs to another account.');
  }
  console.log(`Local super admin ready. Username: ${username}. Password: ${password}.`);
} finally {
  await db.close();
}
```

### Every Single Line & Word Explained

- `const existingSuper = await db.query("SELECT username, email FROM auth.users WHERE global_role = 'SUPER_ADMIN' LIMIT 1");`
  - Checks whether a `SUPER_ADMIN` already exists in PostgreSQL.
- `if (existingSuper.rows.length > 0 && existingSuper.rows[0].email !== email)`:
  - If a DIFFERENT account is already the single `SUPER_ADMIN`, stops cleanly with a readable error instead of trying to violate `idx_single_super_admin`!
  - If the existing `SUPER_ADMIN` IS `admin@syncspace.test` (same `email`), allows re-running `make local-admin` to refresh its password cleanly.
- `VALUES ($1, $2, $3, $4, 'SUPER_ADMIN')` & `ON CONFLICT (username) DO UPDATE SET ... global_role = 'SUPER_ADMIN'`:
  - Creates the very first local `admin` as `'SUPER_ADMIN'`, or upgrades an existing local `admin` row (whose email matches `EXCLUDED.email`) to `'SUPER_ADMIN'`.

---

# PART 2 — INTEGRATION WIRING (`services/backend` & `services/frontend`)

> **Why do we need these tiny updates?**  
> Right now, `services/backend` and `services/frontend` check `globalRole === 'ADMIN'`! If you ONLY update `services/auth` to return `'SUPER_ADMIN'`, then:
> - `services/backend/src/common/auth/verify-token.ts` line 72 would turn `'SUPER_ADMIN'` into `'USER'`!
> - `services/frontend/src/Pages/AdminUsers.tsx` line 34 would kick your `'SUPER_ADMIN'` out of `/admin` and redirect them to `/home`!
>
> Below is every exact line to update — with every single word explained.

---

## Step 7 — `services/backend` (5 Tiny Edits)

### 7.1 `services/backend/src/common/types/authenticated-user.type.ts` (line 10)
```ts
export type GlobalRole = 'USER' | 'ADMIN' | 'SUPER_ADMIN';
```
- `export`: lets other `.ts` files import this type.
- `type GlobalRole = ...`: TypeScript **union type** — declares that any `GlobalRole` variable can ONLY hold one of these 3 exact strings (`|` means "or").

### 7.2 `services/backend/src/common/auth/verify-token.ts` (lines 70–74)
#### Currently:
```ts
  return {
    sub,
    username,
    email,
    globalRole: globalRole === 'ADMIN' ? 'ADMIN' : 'USER',
  };
```
#### Replace with:
```ts
  const normalizedRole =
    globalRole === 'SUPER_ADMIN'
      ? 'SUPER_ADMIN'
      : globalRole === 'ADMIN'
        ? 'ADMIN'
        : 'USER';

  return {
    sub,
    username,
    email,
    globalRole: normalizedRole,
  };
```
#### Every Line & Word Explained:
- `const normalizedRole =`: safely whitelists the string returned by `POST /internal/verify`.
- `globalRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN'`: if `auth` returned `'SUPER_ADMIN'`, keep `'SUPER_ADMIN'`.
- `: globalRole === 'ADMIN' ? 'ADMIN'`: otherwise, if `auth` returned `'ADMIN'`, keep `'ADMIN'`.
- `: 'USER';`: anything else falls back safely to least-privilege `'USER'`.

### 7.3 `services/backend/src/users/users.controller.ts` (lines 25–27)
```ts
function isAdmin(user: AuthenticatedUser): boolean {
  return user.globalRole === 'ADMIN' || user.globalRole === 'SUPER_ADMIN';
}
```
- `user.globalRole === 'ADMIN' || user.globalRole === 'SUPER_ADMIN'`: logical OR (`||`) — returns `true` if the user is EITHER `'ADMIN'` OR `'SUPER_ADMIN'`, and `false` if `'USER'`.
- Because `assertAdmin` and `assertSelfOrAdmin` both call `isAdmin(user)`, updating this ONE function fixes all `/users` routes in `UsersController`!

### 7.4 `services/backend/src/rooms/rooms.controller.ts` (lines 48 & 60)
Add a tiny helper right above `@Controller('rooms')` (around line 26):
```ts
function isGlobalAdmin(user: AuthenticatedUser): boolean {
  return user.globalRole === 'ADMIN' || user.globalRole === 'SUPER_ADMIN';
}
```
Then on **line 48** (`adminOverview`) and **line 60** (`adminRemove`), replace `if (user.globalRole !== 'ADMIN')` with:
```ts
    if (!isGlobalAdmin(user)) {
      throw new ForbiddenException('Admin role required');
    }
```
- `!isGlobalAdmin(user)`: `!` negates the boolean — throws HTTP `403 ForbiddenException` when the user is neither `'ADMIN'` nor `'SUPER_ADMIN'`.

### 7.5 `services/backend/src/common/guards/room-role.guard.ts` (lines 52 & 61)
Right below `const membership = room.members[0];` (line 50), add:
```ts
    const isGlobalAdmin =
      user.globalRole === 'ADMIN' || user.globalRole === 'SUPER_ADMIN';
```
Then update lines 52 & 61:
```ts
    if (room.isPrivate && !membership && !isGlobalAdmin) {
      throw new ForbiddenException('Access denied to private room');
    }

    if (requiredRoles && requiredRoles.length > 0) {
      if (!membership) {
        throw new ForbiddenException('You must be a member of this room to perform this action');
      }

      if (!requiredRoles.includes(membership.role) && !isGlobalAdmin) {
        throw new ForbiddenException(
          `Action requires one of the following roles: [${requiredRoles.join(', ')}]`,
        );
      }
    }
```
- `const isGlobalAdmin = ...`: computes once whether the user has global admin override (`ADMIN` or `SUPER_ADMIN`).
- `!isGlobalAdmin`: allows both `ADMIN` and `SUPER_ADMIN` to inspect/moderate private rooms.

---

## Step 8 — `services/frontend` (5 Tiny Edits)

### 8.1 `services/frontend/src/api/client.ts` (line 11) & `services/frontend/src/data/types.ts` (line 16)
In BOTH files, replace:
```ts
  globalRole?: "USER" | "ADMIN";
```
with:
```ts
  globalRole?: "USER" | "ADMIN" | "SUPER_ADMIN";
```
- `?:`: TypeScript optional property (can be `undefined` before profile finishes loading).
- `"USER" | "ADMIN" | "SUPER_ADMIN"`: allows the frontend TypeScript compiler to accept `'SUPER_ADMIN'` everywhere an `ApiUser` or `Account` is used.

### 8.2 `services/frontend/src/components/AppNav.tsx` (line 48)
Replace:
```ts
  const isAdmin = account?.globalRole === "ADMIN";
```
with:
```ts
  const isAdmin =
    account?.globalRole === "ADMIN" || account?.globalRole === "SUPER_ADMIN";
```
- `account?.globalRole`: optional chaining — safely reads `globalRole` without crashing if `account` is `null` (logged out).
- `||`: treats both `"ADMIN"` and `"SUPER_ADMIN"` as admins so the top navbar shows the `Dashboard` link!

### 8.3 `services/frontend/src/auth/RequireAuth.tsx` (lines 21–33)
Add one tiny helper at line 21 and use it in `RedirectAdmin` and `RedirectIfSignedIn`:
```tsx
function hasAdminRole(role?: string) {
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export function RedirectAdmin() {
  const { account } = useAuth();
  return hasAdminRole(account?.globalRole) ? <Navigate to="/admin" replace /> : <Outlet />;
}

export function RedirectIfSignedIn() {
  const { account, signedIn, loading } = useAuth();
  const params = new URLSearchParams(useLocation().search);

  if (loading) return <LoadingStatus label="Checking your session" />;
  if (signedIn) return <Navigate to={hasAdminRole(account?.globalRole) ? "/admin" : safeNext(params.get("next"))} replace />;
  return <Outlet />;
}
```
- `function hasAdminRole(role?: string)`: returns `true` for `"ADMIN"` or `"SUPER_ADMIN"`.
- `<Navigate to="/admin" replace />`: sends signed-in `ADMIN` and `SUPER_ADMIN` straight to `/admin` (replacing browser history so clicking Back doesn't loop).

### 8.4 `services/frontend/src/Pages/AdminUsers.tsx`
Let's make the Admin UI **actually match our backend `SUPER_ADMIN` rules** so teachers can SEE the difference visually on screen too!

1. **Line 14:** Update `Role` type and add two tiny helpers right below it:
   ```tsx
   type Role = "USER" | "ADMIN" | "SUPER_ADMIN";

   function isAdminRole(role?: string) {
     return role === "ADMIN" || role === "SUPER_ADMIN";
   }

   function formatRole(role: Role) {
     if (role === "SUPER_ADMIN") return "Super Admin";
     if (role === "ADMIN") return "Admin";
     return "User";
   }
   ```
   - `formatRole(role)`: turns raw database enum `"SUPER_ADMIN"` into clean human text `"Super Admin"`.

2. **Line 34 (inside `AdminDashboard`):** Allow both `"ADMIN"` and `"SUPER_ADMIN"`, and pass `callerRole={account.globalRole}` into `<UserManagement>`:
   ```tsx
   if (!isAdminRole(account.globalRole)) return <Navigate to="/home" replace />;
   ```
   and at line 41:
   ```tsx
   <UserManagement
     accountId={account.id}
     callerRole={account.globalRole}
     refreshAccount={refreshAccount}
   />
   ```

3. **Line 152 (signature of `UserManagement`):** Receive `callerRole`:
   ```tsx
   function UserManagement({
     accountId,
     callerRole,
     refreshAccount,
   }: {
     accountId?: string;
     callerRole?: Role;
     refreshAccount?: () => Promise<unknown>;
   }) {
     const isSuperAdmin = callerRole === "SUPER_ADMIN";
   ```
   - `const isSuperAdmin = callerRole === "SUPER_ADMIN";`: simple boolean telling the UI whether the currently logged-in person is a `SUPER_ADMIN`!

4. **Line 203 (inside `save()`):** Only send `globalRole` in the `PATCH` body when `isSuperAdmin` is true AND not editing yourself:
   ```tsx
   body: JSON.stringify({
     username,
     displayName,
     ...(isSuperAdmin && draft.id !== accountId ? { globalRole: draft.globalRole } : {}),
   }),
   ```
   - `...(condition ? { key: value } : {})`: **object spread trick** — if `isSuperAdmin && draft.id !== accountId` is `true`, merges `globalRole` into the JSON body; if `false`, spreads an empty `{}` (adds nothing!).

5. **Lines 262–270 (table row rendering):** Show `formatRole(user.globalRole)` AND hide Edit/Delete buttons on `ADMIN`/`SUPER_ADMIN` rows when a regular `ADMIN` is viewing (and NEVER show Delete on the `SUPER_ADMIN` row!):
   ```tsx
   const canManageRow =
     isSuperAdmin || user.id === accountId || user.globalRole === "USER";
   const canDeleteRow =
     user.id !== accountId &&
     user.globalRole !== "SUPER_ADMIN" &&
     (isSuperAdmin || user.globalRole === "USER");
   ```
   - `canManageRow`: `SUPER_ADMIN` can edit anyone; a regular `ADMIN` can edit themselves OR normal `"USER"` rows, NOT other `"ADMIN"` or `"SUPER_ADMIN"` rows!
   - `canDeleteRow`: nobody sees Delete on their own row (`user.id !== accountId`) or on the `"SUPER_ADMIN"` row; a regular `ADMIN` sees Delete ONLY on `"USER"` rows!
   - Render the Role cell as: `<td className="p-4">{formatRole(user.globalRole)}</td>`
   - Wrap the Edit button with `{canManageRow && (...)}` and the Delete button with `{canDeleteRow && (...)}`.

6. **Lines 291–299 (Edit popup role dropdown):** Show the Role `<select>` ONLY to `SUPER_ADMIN` (never to regular `ADMIN`s!), with **ONLY `User` and `Admin`** (NEVER `Super Admin`!):
   ```tsx
   {isSuperAdmin && draft.id !== accountId && (
     <label className="grid gap-1 text-sm font-medium text-secondary">
       Role
       <select
         className="rounded-lg border border-input bg-background p-2"
         value={draft.globalRole}
         onChange={(event) => setDraft({ ...draft, globalRole: event.target.value as Role })}
       >
         <option value="USER">User</option>
         <option value="ADMIN">Admin</option>
       </select>
     </label>
   )}
   ```
   - Notice `<option value="SUPER_ADMIN">` is **NOT** in the dropdown — there is zero UI option to create a second `SUPER_ADMIN`!
   - `event.target.value as Role`: TypeScript type assertion telling TS the `<select>` value is one of our `Role` strings.
   - Remember: hiding buttons in the UI is just UX convenience — **the real locks live in Step 1 (`idx_single_super_admin`) and Step 5 (`enum: ['USER', 'ADMIN']` + `routes/rbac.js`)**, which still reject `curl` attacks with `400` / `403`!

---

# PART 3 — LIVE VERIFICATION LAB (PROVE IT TO YOURSELF & THE TEACHERS!)

After you type every change above by hand, rebuild and restart the stack:

```bash
docker compose up -d --build auth backend frontend
```

If you already had a local `admin` user in Postgres, upgrade them cleanly with:

```bash
make local-admin
```
*(Or check with SQL: `docker compose exec postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT username, email, global_role FROM auth.users;"`)*

Now run these **6 live `curl` tests** to prove every single `SUPER_ADMIN` rule works!

### 1. Create a helper user (`helper_bob`) and a regular user (`victim_alice`):
```bash
curl -sk -X POST https://localhost:8443/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"helper_bob","email":"bob@syncspace.test","password":"Password123!"}'

curl -sk -X POST https://localhost:8443/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"victim_alice","email":"alice@syncspace.test","password":"Password123!"}'
```

### 2. Log in as Founder (`SUPER_ADMIN`) and save their JWT + ID:
```bash
SUPER_TOKEN=$(curl -sk -X POST https://localhost:8443/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin"}' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken);")

# Inspect all users & copy SUPER_ID, BOB_ID, ALICE_ID:
curl -sk https://localhost:8443/api/rbac/admin/users \
  -H "Authorization: Bearer $SUPER_TOKEN"
```

### 3. Founder (`SUPER_ADMIN`) promotes `helper_bob` to `ADMIN` -> **Expected `200 OK`**:
```bash
curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<BOB_ID>" \
  -H "Authorization: Bearer $SUPER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"globalRole":"ADMIN"}'
```

### 4. Log in as the new helper `ADMIN` (`helper_bob`):
```bash
BOB_TOKEN=$(curl -sk -X POST https://localhost:8443/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"helper_bob","password":"Password123!"}' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken);")
```

### 5. THE JURY'S EXACT ATTACK — `helper_bob` (`ADMIN`) tries to take over the Founder (`SUPER_ADMIN`)!

- **Attack A: `helper_bob` tries to DELETE Founder -> MUST return `403 Forbidden`!**
  ```bash
  curl -sk -i -X DELETE "https://localhost:8443/api/rbac/admin/users/<SUPER_ID>" \
    -H "Authorization: Bearer $BOB_TOKEN"
  ```
- **Attack B: `helper_bob` tries to DEMOTE Founder to `USER` -> MUST return `403 Forbidden`!**
  ```bash
  curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<SUPER_ID>" \
    -H "Authorization: Bearer $BOB_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"globalRole":"USER"}'
  ```
- **Attack C: `helper_bob` tries to PROMOTE himself to `SUPER_ADMIN` -> MUST return `400 Bad Request` (rejected by AJV schema before handler even runs!)**
  ```bash
  curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<BOB_ID>" \
    -H "Authorization: Bearer $BOB_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"globalRole":"SUPER_ADMIN"}'
  ```
- **Attack D: `helper_bob` tries to PROMOTE `victim_alice` to `ADMIN` -> MUST return `403 Forbidden`!**
  ```bash
  curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<ALICE_ID>" \
    -H "Authorization: Bearer $BOB_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"globalRole":"ADMIN"}'
  ```
- **Attack E: Even Founder (`SUPER_ADMIN`) tries to create a 2nd `SUPER_ADMIN` -> MUST return `400 Bad Request` (strictly ONE `SUPER_ADMIN` ever!)**
  ```bash
  curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<BOB_ID>" \
    -H "Authorization: Bearer $SUPER_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"globalRole":"SUPER_ADMIN"}'
  ```

### 6. Prove helper `ADMIN` can STILL do their normal job & Founder cannot lock themselves out!

- **Helper `ADMIN` edits regular `USER` `victim_alice`'s display name -> MUST return `200 OK`!**
  ```bash
  curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<ALICE_ID>" \
    -H "Authorization: Bearer $BOB_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"displayName":"Alice Moderated"}'
  ```
- **Founder (`SUPER_ADMIN`) tries to demote themselves -> MUST return `400 Bad Request`!**
  ```bash
  curl -sk -i -X PATCH "https://localhost:8443/api/rbac/admin/users/<SUPER_ID>" \
    -H "Authorization: Bearer $SUPER_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"globalRole":"USER"}'
  ```
- **Founder (`SUPER_ADMIN`) removes rogue `helper_bob` -> MUST return `200 OK`!**
  ```bash
  curl -sk -i -X DELETE "https://localhost:8443/api/rbac/admin/users/<BOB_ID>" \
    -H "Authorization: Bearer $SUPER_TOKEN"
  ```

---

### Quick Sanity Check for Existing Unit Tests
After finishing Part 2, run backend & frontend tests to confirm zero regressions:
```bash
cd services/backend && npm test
cd ../frontend && npm test
```
