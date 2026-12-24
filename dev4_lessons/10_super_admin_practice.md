# Practice: Adding `SUPER_ADMIN` Hierarchy (Every Single Line & Word Explained)

> **Goal:** Fix the exact hole the jury found: right now, if the first `ADMIN` promotes a helper to `ADMIN`, that new `ADMIN` can immediately delete or demote the founder and take over the project!
>
> **How to use this file:** I did **not** touch your source files. Every single step shows the **exact lines to write**, followed immediately by a **line-by-line, word-by-word explanation** so you can type every line yourself by hand and defend every single character!

---

## 0. The Exact Permission Rules (Keep This Table in Front of You)

| Action | `USER` | `ADMIN` (Helper) | `SUPER_ADMIN` (Founder / Owner) |
| :--- | :---: | :---: | :---: |
| Open `/rbac/admin/users` (`GET`) | `403` | `200` (Allowed) | `200` (Allowed) |
| Edit own `username` / `displayName` | — | `200` (Allowed) | `200` (Allowed) |
| Change own `globalRole` (self-demote OR self-promote!) | — | **`400` Blocked** | **`400` Blocked** |
| Edit a regular `USER`'s `username` / `displayName` | `403` | `200` (Allowed) | `200` (Allowed) |
| Delete a regular `USER` | `403` | `200` (Allowed) | `200` (Allowed) |
| Promote/demote ANYONE's role (`USER` / `ADMIN` / `SUPER_ADMIN`) | `403` | **`403` Blocked** | `200` (Allowed) |
| Edit or delete an `ADMIN` | `403` | **`403` Blocked** | `200` (Allowed) |
| Edit, demote, or delete a `SUPER_ADMIN` | `403` | **`403` Blocked** | Only if **another** `SUPER_ADMIN` AND `countSuperAdmins > 1` (else `400`) |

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

### Change ONLY `'ADMIN'` to `'SUPER_ADMIN'`:
```js
      const globalRole =
        fastify.config.adminBootstrapEmail && email === fastify.config.adminBootstrapEmail
          ? 'SUPER_ADMIN'
          : 'USER';
```

### Every Single Line & Word Explained

- `const globalRole =`
  - `const`: declares a variable whose value cannot be reassigned later in this handler.
  - `globalRole`: holds the role string we are about to insert into `auth.users.global_role`.
- `fastify.config.adminBootstrapEmail && email === fastify.config.adminBootstrapEmail`
  - `fastify.config.adminBootstrapEmail`: reads the lowercased bootstrap email loaded from Vault (`secret/data/auth`), or `null` if unset.
  - `&&`: logical AND — first guarantees `adminBootstrapEmail` is NOT `null`/empty (so two empty values can never accidentally match!).
  - `email === fastify.config.adminBootstrapEmail`: strict equality check comparing the normalized (trimmed + lowercased) registering email against the Vault bootstrap email.
- `? 'SUPER_ADMIN'`
  - Ternary operator (`condition ? valueIfTrue : valueIfFalse`). If the registering email IS the founder's bootstrap email, assign **`'SUPER_ADMIN'`** so the founder cannot be deleted by helper `ADMIN`s they promote later!
- `: 'USER';`
  - Every other user who registers gets `'USER'` — never `'ADMIN'` or `'SUPER_ADMIN'`.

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

### Change ONLY `'ADMIN'` to `'SUPER_ADMIN'`:
```js
  const globalRole =
    config.adminBootstrapEmail && profile.email === config.adminBootstrapEmail
      ? 'SUPER_ADMIN'
      : 'USER';
```

### Every Single Line & Word Explained

- Why must we change this file too? Because if the founder signs up for the first time using **"Continue with Google"** instead of password signup, `findOrCreateGoogleUser()` runs instead of `POST /auth/register`.
- `config.adminBootstrapEmail && profile.email === config.adminBootstrapEmail`: checks that `ADMIN_BOOTSTRAP_EMAIL` is set AND strictly matches Google's lowercased `profile.email`.
- `? 'SUPER_ADMIN' : 'USER';`: grants `'SUPER_ADMIN'` to the bootstrap founder and `'USER'` to everyone else, matching `routes/auth.js` 100%.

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

## Step 5 — `services/auth/src/routes/rbac.js` (THE HEART OF SUPER ADMIN!)

Open `services/auth/src/routes/rbac.js`. We will upgrade **3 parts** in this file:
1. Replace `countAdmins` with `countSuperAdmins` (lines 32–37)
2. Upgrade `PATCH /rbac/admin/users/:userId` (lines 74–148)
3. Upgrade `DELETE /rbac/admin/users/:userId` (lines 150–201)

*(Notice `GET /rbac/admin/users` at lines 40–72 does NOT need any change! Both `ADMIN` and `SUPER_ADMIN` pass `requireAdmin` and can view the user list.)*

---

### Step 5A — Replace `countAdmins` (lines 32–37)

#### What you currently have:
```js
async function countAdmins(db) {
  const result = await db.query(
    "SELECT COUNT(*)::int AS total FROM auth.users WHERE global_role = 'ADMIN'",
  );
  return result.rows[0].total;
}
```

#### Replace it with:
```js
async function countSuperAdmins(db) {
  const result = await db.query(
    "SELECT COUNT(*)::int AS total FROM auth.users WHERE global_role = 'SUPER_ADMIN'",
  );
  return result.rows[0].total;
}
```

#### Every Single Line & Word Explained

1. `async function countSuperAdmins(db) {`
   - `async`: marks the function asynchronous so we can `await` the PostgreSQL query inside it.
   - `countSuperAdmins`: renamed from `countAdmins` because now the **irreplaceable platform owner** is `'SUPER_ADMIN'`! Having `0` helper `ADMIN`s is completely fine as long as at least `1` `SUPER_ADMIN` exists — having `0` `SUPER_ADMIN`s would lock the platform forever!
   - `(db)`: receives `fastify.db` as its parameter.
2. `const result = await db.query(`
   - Runs the SQL query and waits for PostgreSQL's result object.
3. `"SELECT COUNT(*)::int AS total FROM auth.users WHERE global_role = 'SUPER_ADMIN'",`
   - Double quotes `"..."` in JS let us use single quotes `'SUPER_ADMIN'` inside the SQL string cleanly without escaping!
   - `COUNT(*)`: counts how many rows match the `WHERE` condition.
   - **`::int`**: **PostgreSQL type cast to 32-bit integer!** Why? Without `::int`, PostgreSQL's `COUNT(*)` returns a 64-bit `BIGINT`, and Node's `pg` driver converts `BIGINT` into a JavaScript **string** like `"1"` (because JS numbers lose precision past 2^53). Casting `::int` returns a real JavaScript number `1`!
   - `AS total`: names the returned column `total` so we can read `result.rows[0].total`.
   - `WHERE global_role = 'SUPER_ADMIN'`: counts ONLY rows whose role is `'SUPER_ADMIN'`.
4. `return result.rows[0].total;`
   - `COUNT(*)` ALWAYS returns exactly 1 row (even if the count is `0`), so `result.rows[0].total` is guaranteed to be an integer (`0`, `1`, `2`, ...).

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
            globalRole: { type: 'string', enum: ['USER', 'ADMIN', 'SUPER_ADMIN'] },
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

      if (userId !== request.user.sub && callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER') {
        return reply.code(403).send({ error: 'Only a super admin can modify an admin or super admin' });
      }

      if (newRole !== null && newRole !== targetUser.global_role && callerRole !== 'SUPER_ADMIN') {
        return reply.code(403).send({ error: 'Only a super admin can change user roles' });
      }

      if (targetUser.global_role === 'SUPER_ADMIN' && newRole !== null && newRole !== 'SUPER_ADMIN') {
        const superAdminCount = await countSuperAdmins(fastify.db);
        if (superAdminCount <= 1) {
          return reply.code(400).send({ error: 'Cannot demote the last remaining super admin' });
        }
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

1. **`globalRole: { type: 'string', enum: ['USER', 'ADMIN', 'SUPER_ADMIN'] },`**
   - `type: 'string'`: AJV verifies the field is a string.
   - `enum: ['USER', 'ADMIN', 'SUPER_ADMIN']`: AJV ONLY accepts one of these 3 exact values. Sending `"globalRole": "ROOT"` fails automatically with `400 Bad Request` before our handler runs!
   - *(Why allow `'SUPER_ADMIN'` in the schema here? So a founder `SUPER_ADMIN` can promote a co-founder to `SUPER_ADMIN` if needed — while our handler strictly blocks regular `ADMIN`s from EVER assigning `ADMIN` or `SUPER_ADMIN` with `403`!)*

2. **`const { userId } = request.params;`**
   - Object destructuring: pulls `request.params.userId` (the `:userId` UUID from the URL, already validated by `userIdParamsSchema`) into a local constant `userId`.

3. **`const callerRole = request.callerRole;`**
   - Reads the caller's **live DB role** (`'ADMIN'` or `'SUPER_ADMIN'`) that `fastify.requireAdmin` attached in Step 4.

4. **`const newUsername = request.body.username?.trim() ?? null;`**
   - `request.body.username`: the optional `username` field sent in JSON.
   - `?.trim()`: **optional chaining** — if `username` was NOT sent (`undefined`), `?.` safely returns `undefined` instead of crashing with `Cannot read properties of undefined`. If it WAS sent, `.trim()` removes leading/trailing spaces.
   - `?? null`: **nullish coalescing** — converts `undefined` into SQL `null` (so `COALESCE($1, username)` keeps the old username!).

5. **`const newDisplayName = request.body.displayName?.trim() || null;`**
   - Notice `|| null` instead of `?? null`! Why? If someone sends `"displayName": "   "`, `.trim()` turns it into `""` (an empty string). `"" ?? null` would keep `""` (wiping the user's name blank!), whereas `"" || null` turns empty string `""` into `null` so `COALESCE` keeps the old display name!

6. **`const newRole = request.body.globalRole ?? null;`**
   - Either `'USER'`, `'ADMIN'`, `'SUPER_ADMIN'`, or `null` if `globalRole` wasn't included in the request body.

7. **Guard #1 — Blocking Self Role-Change (both self-demote AND self-promote!):**
   ```js
   if (userId === request.user.sub && newRole !== null && newRole !== callerRole) {
     return reply.code(400).send({ error: 'Admins cannot change their own role' });
   }
   ```
   - `userId === request.user.sub`: true ONLY when the caller is editing **their own account**.
   - `newRole !== null`: true when the caller sent a `globalRole` field.
   - `newRole !== callerRole`: true when the caller is trying to **change** their role to something different from what they currently have!
     - Blocks `SUPER_ADMIN` from demoting themselves to `ADMIN` or `USER`.
     - Blocks `ADMIN` from demoting themselves to `USER` **AND** blocks `ADMIN` from promoting themselves to `SUPER_ADMIN`!
     - Still ALLOWS an `ADMIN` or `SUPER_ADMIN` to edit their own `username` or `displayName`!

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
   - Looks up the target user's current `id` and `global_role` in `auth.users`.
   - If `!targetUser` (UUID doesn't exist in DB), immediately stops with `404 Not Found`.

9. **Guard #2 — Hierarchy Shield (Regular `ADMIN` CANNOT touch `ADMIN` or `SUPER_ADMIN`!):**
   ```js
   if (userId !== request.user.sub && callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER') {
     return reply.code(403).send({ error: 'Only a super admin can modify an admin or super admin' });
   }
   ```
   - `userId !== request.user.sub`: only applies when editing **someone else** (so an `ADMIN` can still edit their own `displayName`!).
   - `callerRole !== 'SUPER_ADMIN'`: true when the caller is only a regular helper `'ADMIN'`.
   - `targetUser.global_role !== 'USER'`: true when the target is an `'ADMIN'` OR a `'SUPER_ADMIN'`.
   - All 3 true → **`403 Forbidden`**! A newly promoted `ADMIN` can **NEVER** edit, rename, or demote the founder (`SUPER_ADMIN`) or another `ADMIN`!

10. **Guard #3 — Role-Change Shield (ONLY `SUPER_ADMIN` can promote or demote anyone!):**
    ```js
    if (newRole !== null && newRole !== targetUser.global_role && callerRole !== 'SUPER_ADMIN') {
      return reply.code(403).send({ error: 'Only a super admin can change user roles' });
    }
    ```
    - `newRole !== null`: the request included `globalRole`.
    - **`newRole !== targetUser.global_role`**: **SUPER IMPORTANT DETAIL!** Why did we write `!== targetUser.global_role`?
      - Suppose regular `ADMIN` Bob edits regular `USER` Alice's `displayName`, and the frontend form submits `{ username: "alice", displayName: "Alice M.", globalRole: "USER" }`.
      - Here `newRole` is `'USER'` and `targetUser.global_role` is ALREADY `'USER'`, so `newRole !== targetUser.global_role` is `false` → **allowed!**
      - Now suppose regular `ADMIN` Bob tries to promote Alice to `'ADMIN'` or `'SUPER_ADMIN'`. Now `'ADMIN' !== 'USER'` is `true` AND `callerRole !== 'SUPER_ADMIN'` is `true` → **`403 Forbidden`!** Only a `SUPER_ADMIN` can ever grant or revoke roles!

11. **Guard #4 — Last-Super-Admin Shield:**
    ```js
    if (targetUser.global_role === 'SUPER_ADMIN' && newRole !== null && newRole !== 'SUPER_ADMIN') {
      const superAdminCount = await countSuperAdmins(fastify.db);
      if (superAdminCount <= 1) {
        return reply.code(400).send({ error: 'Cannot demote the last remaining super admin' });
      }
    }
    ```
    - Runs when a target is currently `'SUPER_ADMIN'` AND the request is trying to change their role to `'ADMIN'` or `'USER'`.
    - Calls `await countSuperAdmins(fastify.db)` to check how many `'SUPER_ADMIN'` accounts exist in PostgreSQL right now.
    - If `superAdminCount <= 1`, blocks with `400 Bad Request` so SyncSpace can NEVER end up with zero `SUPER_ADMIN`s!

12. **Atomic Partial Update (`COALESCE`) & Duplicate Username (`23505`):**
    ```js
    SET username = COALESCE($1, username),
      display_name = COALESCE($2, display_name),
      global_role = COALESCE($3, global_role),
      updated_at = NOW()
    WHERE id = $4
    RETURNING id, username, email, display_name, global_role, created_at
    ```
    - `COALESCE($1, username)`: PostgreSQL built-in function that returns the **first non-NULL argument**. If `$1` is `null` (caller didn't send `username`), it keeps the existing `username` column untouched; if `$1` is a string, it updates it!
    - `updated_at = NOW()`: stamps the exact update timestamp.
    - `RETURNING ...`: returns the freshly updated row in the same round-trip (explicitly omitting `password_hash`).
    - `if (err.code === '23505')`: catches PostgreSQL's unique constraint violation if the new `username` is already taken by someone else → `409 Conflict`.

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

      if (callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER') {
        return reply.code(403).send({ error: 'Only a super admin can delete an admin or super admin' });
      }

      if (targetUser.global_role === 'SUPER_ADMIN') {
        const superAdminCount = await countSuperAdmins(fastify.db);
        if (superAdminCount <= 1) {
          return reply.code(400).send({ error: 'Cannot delete the last remaining super admin' });
        }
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

1. `const { userId } = request.params;` — extracts the target UUID from `/rbac/admin/users/:userId`.
2. `const callerRole = request.callerRole;` — reads the caller's live DB role (`'ADMIN'` or `'SUPER_ADMIN'`) set by `requireAdmin`.
3. `if (userId === request.user.sub) { return reply.code(400).send({ error: 'Admins cannot delete their own account' }); }`
   - Self-delete guard: nobody (neither `ADMIN` nor `SUPER_ADMIN`) can delete themselves via the admin dashboard.
4. `const existingResult = await fastify.db.query('SELECT id, global_role FROM auth.users WHERE id = $1', [userId]);`
   - Fetches the target's live `global_role`; if missing (`!targetUser`), returns `404 User not found`.
5. **`if (callerRole !== 'SUPER_ADMIN' && targetUser.global_role !== 'USER')`**
   - **THIS IS THE EXACT LINE THAT FIXES THE JURY'S ATTACK!**
   - Suppose Founder (`SUPER_ADMIN`) promotes Bob to `'ADMIN'`.
   - Bob sends `DELETE /api/rbac/admin/users/<founderId>`:
     - `callerRole !== 'SUPER_ADMIN'` → `'ADMIN' !== 'SUPER_ADMIN'` is **`true`**
     - `targetUser.global_role !== 'USER'` → `'SUPER_ADMIN' !== 'USER'` is **`true`**
     - Both true → **`403 Forbidden`: `'Only a super admin can delete an admin or super admin'`**!
   - Same if Bob tries to delete another helper `'ADMIN'` → **`403 Forbidden`**!
   - If Bob deletes a normal `'USER'` (e.g., spammer Eve) → `targetUser.global_role !== 'USER'` is **`false`** → **allowed!**
6. **`if (targetUser.global_role === 'SUPER_ADMIN') { const superAdminCount = await countSuperAdmins(fastify.db); if (superAdminCount <= 1) ... }`**
   - Even a `SUPER_ADMIN` can never leave the platform with zero `SUPER_ADMIN`s (`400`).
7. `await fastify.db.query('DELETE FROM auth.users WHERE id = $1', [userId]);`
   - Deletes the user row from `auth.users`. Because `auth.refresh_tokens` and `auth.oauth_accounts` both have `REFERENCES auth.users(id) ON DELETE CASCADE`, PostgreSQL automatically deletes all their refresh tokens and linked OAuth accounts in the same transaction!

---

## Step 6 — `scripts/create-local-admin.mjs`

Open `scripts/create-local-admin.mjs` (lines 14–20).

### What you currently have:
```js
    `INSERT INTO auth.users (username, email, password_hash, display_name, global_role)
     VALUES ($1, $2, $3, $4, 'ADMIN')
     ON CONFLICT (username) DO UPDATE
     SET password_hash = EXCLUDED.password_hash, global_role = 'ADMIN', updated_at = NOW()
     WHERE auth.users.email = EXCLUDED.email
     RETURNING username`,
```

### Replace both `'ADMIN'` with `'SUPER_ADMIN'`:
```js
    `INSERT INTO auth.users (username, email, password_hash, display_name, global_role)
     VALUES ($1, $2, $3, $4, 'SUPER_ADMIN')
     ON CONFLICT (username) DO UPDATE
     SET password_hash = EXCLUDED.password_hash, global_role = 'SUPER_ADMIN', updated_at = NOW()
     WHERE auth.users.email = EXCLUDED.email
     RETURNING username`,
```

### Every Single Line & Word Explained

- `VALUES ($1, $2, $3, $4, 'SUPER_ADMIN')`: when creating the local `admin` account on a fresh DB, gives it `'SUPER_ADMIN'` right away.
- `ON CONFLICT (username) DO UPDATE`: PostgreSQL "upsert" — if a row with `username = 'admin'` already exists, update it instead of failing with `23505`.
- `SET password_hash = EXCLUDED.password_hash, global_role = 'SUPER_ADMIN', updated_at = NOW()`:
  - `EXCLUDED` is PostgreSQL's special keyword representing the new row we tried to insert.
  - Updates the existing local `admin`'s `global_role` to `'SUPER_ADMIN'` too (so re-running `make local-admin` automatically upgrades your existing local `admin`!).
- `WHERE auth.users.email = EXCLUDED.email`: safety guard — only updates if the existing `'admin'` username also belongs to `admin@syncspace.test`, so it won't overwrite a real user who picked the username `admin`.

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

5. **Lines 262–270 (table row rendering):** Show `formatRole(user.globalRole)` AND hide Edit/Delete buttons on `ADMIN`/`SUPER_ADMIN` rows when a regular `ADMIN` is viewing:
   ```tsx
   const canManageRow =
     isSuperAdmin || user.id === accountId || user.globalRole === "USER";
   const canDeleteRow =
     user.id !== accountId && (isSuperAdmin || user.globalRole === "USER");
   ```
   - `canManageRow`: `SUPER_ADMIN` can edit anyone; a regular `ADMIN` can edit themselves OR normal `"USER"` rows, NOT other `"ADMIN"` or `"SUPER_ADMIN"` rows!
   - `canDeleteRow`: nobody sees Delete on their own row (`user.id !== accountId`); a regular `ADMIN` sees Delete ONLY on `"USER"` rows!
   - Render the Role cell as: `<td className="p-4">{formatRole(user.globalRole)}</td>`
   - Wrap the Edit button with `{canManageRow && (...)}` and the Delete button with `{canDeleteRow && (...)}`.

6. **Lines 291–299 (Edit popup role dropdown):** Show the Role `<select>` ONLY to `SUPER_ADMIN` (never to regular `ADMIN`s!), and include `Super Admin`:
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
         <option value="SUPER_ADMIN">Super Admin</option>
       </select>
     </label>
   )}
   ```
   - `event.target.value as Role`: TypeScript type assertion telling TS the `<select>` value is one of our 3 `Role` strings.
   - Remember: hiding buttons in the UI is just UX convenience — **the real security lives in Step 5 (`services/auth/src/routes/rbac.js`)**, which still returns `403` even if a helper `ADMIN` attacks directly with `curl`!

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
- **Attack C: `helper_bob` tries to PROMOTE himself to `SUPER_ADMIN` -> MUST return `400 Bad Request`!**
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
