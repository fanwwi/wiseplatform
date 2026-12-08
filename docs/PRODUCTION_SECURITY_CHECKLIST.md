# WISE Admissions Platform — Production Security Deployment Checklist

Use this checklist before promoting any commit to staging or production. **Never commit `.env` files, API keys, vault keys, or database dumps to Git.**

---

## 1. Backend Environment Variables (`server/.env` / Secrets Manager)

Reference template: [server/.env.example](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/.env.example)  
Validation logic: [env.validation.ts](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/server/src/config/env.validation.ts)

- [ ] `NODE_ENV=production`
- [ ] **`JWT_ACCESS_SECRET`**: >= 32 random bytes (e.g., `openssl rand -hex 32`), unique.
- [ ] **`JWT_REFRESH_SECRET`**: >= 32 random bytes, **strictly distinct** from `JWT_ACCESS_SECRET` (`env.validation.ts` rejects equal values in production).
- [ ] **`CREDENTIAL_VAULT_SECRET`**: >= 32 random bytes, **strictly distinct** from `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (required in production).
- [ ] **Optional Vault Key Migration Flag**: Only set `CREDENTIAL_VAULT_LEGACY_JWT_FALLBACK=true` temporarily if pre-remediation `v1:` encrypted passwords in `users.encrypted_generated_password` must still be readable; re-encrypt or rotate affected users and remove this flag promptly.
- [ ] **`FRONTEND_ORIGIN`**: Exact HTTPS origin(s), comma-separated (e.g., `https://wise.example.com`), no wildcards (`*`), no trailing slashes.
- [ ] **`APP_PUBLIC_URL`**: Exact HTTPS public origin used in invitation activation links.
- [ ] **`COOKIE_SECURE=true`** and **`COOKIE_SAME_SITE=lax`** (use `none` only if frontend and backend run on different eTLD+1 domains, and keep `COOKIE_SECURE=true`). Set `COOKIE_DOMAIN` only when subdomains share cookies intentionally.
- [ ] **`TRUST_PROXY_HOPS`**: Match exact proxy count in front of NestJS (e.g., `1` for Nginx -> NestJS, `2` for Cloudflare -> Nginx -> NestJS) so rate limiting (`req.ip`) cannot be spoofed via forged `X-Forwarded-For` headers.
- [ ] **`SWAGGER_ENABLED=false`**: Leave unset or `false` in production. Swagger requires **both** `SWAGGER_ENABLED=true` and `SWAGGER_PRODUCTION_OPT_IN=true` to mount `/api/v1/docs`.
- [ ] **`DEV_MAILBOX_ENABLED=false`** and **`DEV_MAIL_LOG_VERBOSE=false`**.
- [ ] **`MAIL_PROVIDER=smtp`**: Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (`env.validation.ts` rejects `memory` and `console` in production, and blocks `DevMailboxController`).
- [ ] **`REDIS_ENABLED=true`**: Configure strong **`REDIS_PASSWORD`** or authenticated/TLS **`REDIS_URL`** (`rediss://...`) so rate limits share state across replicas.
- [ ] **`RATE_LIMIT_DISABLED`**: Must be unset or `false`.

---

## 2. Frontend Environment & Security Headers (Vercel / Next.js)

Reference config: [next.config.mjs](file:///D:/%D0%BC%D0%BE%D0%B8%20%D1%84%D0%B0%D0%B9%D0%BB%D1%8B/frontend/other%20projs/wiseplatform/next.config.mjs)

- [ ] Set `NEXT_PUBLIC_API_URL` and/or `BACKEND_INTERNAL_URL` cleanly (prefer same-site Next.js rewrite `/api/v1/*` -> `${BACKEND_INTERNAL_URL}/api/v1/*` so HttpOnly cookies remain first-party `SameSite=Lax`).
- [ ] Verify **no secrets** exist in any `NEXT_PUBLIC_*` variable.
- [ ] Confirm production responses serve:
  - `Content-Security-Policy`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- [ ] Ensure `next.config.mjs` `CSP` `connect-src` / `img-src` allows your S3/R2 presigned upload/download domain if direct browser uploads/previews use S3 presigned URLs.

---

## 3. PostgreSQL, Redis & Object Storage Infrastructure

- [ ] **PostgreSQL:** Enforce TLS connections (`?sslmode=require`), restrict network ingress to backend private VPC/subnet, run automated encrypted backups, and revoke unnecessary superuser grants from the app role.
- [ ] **Redis:** Require TLS + strong ACL/password authentication, bind private network only, and verify `SecurityRateLimiter` keys expire cleanly.
- [ ] **S3 / R2 / MinIO Storage:**
  - Block all public bucket access (`Block Public Access = ON`; no public-read bucket policies).
  - Scope IAM credentials strictly to `s3:PutObject`, `s3:GetObject`, `s3:HeadObject`, `s3:DeleteObject` inside the configured bucket prefix.
  - Configure bucket CORS strictly to `FRONTEND_ORIGIN` for `PUT` presigned uploads if direct browser presigned uploads are enabled.
  - Enable S3 lifecycle cleanup / server-side bucket encryption (SSE-S3 / SSE-KMS).

---

## 4. Reverse Proxy / Edge Controls (Nginx / Cloudflare)

- [ ] Enforce TLS 1.2+ / 1.3 and HTTP -> HTTPS `301` redirect at the edge.
- [ ] Strip/overwrite untrusted `X-Forwarded-For` / `X-Real-IP` headers at the edge boundary to align with `TRUST_PROXY_HOPS`.
- [ ] Set client max body size (`client_max_body_size 20m` for document uploads, matching `15 MB` upload limit + multipart overhead, while keeping NestJS JSON bodies capped at `1mb`).

---

## 5. Post-Deploy Verification Runbook (Non-Destructive)

- [ ] Confirm `GET /api/v1/health` returns `200 OK` with PostgreSQL and Redis connected (`status: "ok"`), without leaking internal credentials.
- [ ] Confirm `GET /api/v1/docs` returns `404 Not Found` in production.
- [ ] Confirm unauthenticated `GET /api/v1/students`, `/api/v1/users`, and `/api/v1/dev/mailbox` return `401 Unauthorized` / `404 Not Found`.
- [ ] Confirm login issues `HttpOnly`, `Secure`, `SameSite` cookies and cross-origin `POST /api/v1/auth/login` from an unapproved `Origin` or missing `X-Requested-With` returns `403`.
- [ ] Confirm rate limiting returns `429 Too Many Requests` + `Retry-After` after threshold bursts on `/auth/login`.
- [ ] Confirm Student login receives `403` on `/issues/students/:id/shared`, `POST /universities/custom`, `PATCH /students/:id` (`gpa`/`programStartDate`), and `DELETE /deadlines/:id/permanent`.
- [ ] Confirm document upload rejects mismatched magic bytes (e.g., `.html`/script renamed to `.pdf`) with `400 Bad Request` and S3 presigned downloads include `Content-Disposition: attachment`.
