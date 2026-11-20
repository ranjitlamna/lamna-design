# Authentication & Tenancy

Lamna Design delegates identity and tenancy to **LamnaPlus**. It does **not** mint Plus JWTs or store Plus passwords. It verifies Plus access tokens **and** org integrator keys minted in Admin (`lmk_…`, hashed in Prisma `ApiKey`).

## JWT contract

Access tokens are signed JWTs (HS256). Required claims:

| claim    | type                        | meaning                                  |
|----------|-----------------------------|------------------------------------------|
| `userId` | string                      | LamnaPlus user identifier                |
| `orgId`  | string                      | Tenant the user is acting on behalf of   |
| `email`  | string (optional)           | User email                               |
| `phone`  | string (optional)           | User phone                               |
| `roles`  | string[] (`member`/`designer`/`admin`/`owner`) | Authorization claims |
| `iat`    | number                      | Issued-at, seconds since epoch           |
| `exp`    | number                      | Expiry, seconds since epoch              |

The shared Zod schema for the payload is `JwtPayloadSchema` in `@lamna/types`. The API rejects tokens that fail this validation.

## Algorithm pinning

`server/src/middleware/auth.ts` calls `jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })`. The `none` algorithm and any other algorithm are explicitly rejected.

## Token storage on the client

The React app keeps the **access token in memory only** (Zustand state, never `localStorage` / `sessionStorage`). On a fresh page load the SPA calls `POST /auth/refresh` against LamnaPlus once; that endpoint returns a new access token if the LamnaPlus refresh cookie (`HttpOnly; Secure; SameSite=Strict`) is still valid.

This means an XSS in our SPA cannot steal a long-lived credential, only a short-lived access token.

## Refresh flow

```mermaid
sequenceDiagram
  participant SPA
  participant LamnaPlus
  participant API
  SPA->>LamnaPlus: POST /auth/refresh (cookie)
  LamnaPlus-->>SPA: { token } (15-min JWT)
  SPA->>API: GET /api/v1/projects (Bearer)
  API-->>SPA: 200 OK
```

If the API returns `401`, the Axios interceptor calls `refreshAccessToken()` once and retries the failed request. If the refresh also fails, the user is redirected to `/login`.

## Integrator API keys (`lmk_…`)

Admin (`/admin/api-keys`) mints a secret once. Prefix is stored in the clear; the secret is SHA-256 hashed. Send `Authorization: Bearer lmk_…`. Scopes `*` / `read` / `write` map to HTTP method class (`requireApiKeyScope`), not resource ACLs. Revoke invalidates immediately. Rate limit: `RATE_LIMIT_API_KEY_MAX` (default 60/min). Plus JWT path is unchanged.

## Multi-tenant isolation

Every request that touches a tenant resource scopes its `WHERE` clause by `req.user.orgId`. There is also an automated **contract test** in `server/test/tenancy.test.ts` that proves a token from Org A cannot read or modify any row owned by Org B.

## Roles

Use the `requireRole(role)` middleware factory:

```ts
router.delete('/projects/:id', requireRole('admin'), controller.deleteProject);
```

Role hierarchy (each implies all earlier ones): `member` < `designer` < `admin` < `owner`.
