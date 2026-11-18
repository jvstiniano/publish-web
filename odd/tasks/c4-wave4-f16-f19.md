Objective: Implement MyPublish «Conecta» web client Wave 4 features F16–F19 (docs/contrato_cliente_web.md) against publish-api (http://localhost:8000).
Branch: feat/c4-wave4-f16-f19 | Delivery strategy: single-pr | Test runner: npx vitest run | Engram mirror: odd/c4-wave4-f16-f19/tasks (pending — .engram/config.json missing project_name)
Forecast authored changed lines: ~1600 lines across T1–T4 (work-unit commits per feature slice on feat/c4-wave4-f16-f19).

## Specs

- **S1 (User Scope)**: "Hola, continuamos con la Ola 4 con F16 a F19 (imágenes/renditions, artes publicitarias y aprobación externa, búsqueda/consultas guardadas y stream SSE /events), seguimos sobre una nueva rama."
- **S2 (F16 — Imágenes y renditions)**:
  - `POST /assets/{asset_id}/file` (`multipart/form-data`, field `file`, requires `P(edit)` + active check-out via `executeWithCheckoutRetry`, returns `202 FileUploadAccepted`).
  - `GET /assets/{asset_id}/renditions?major&minor` (`native`, `thumb` 256px, `preview` 1600px; short-interval polling while `thumb`/`preview` or `width`/`height` are pending for image assets).
  - `GET /assets/{asset_id}/renditions/{rendition_id}/content` fetched with `Authorization: Bearer` and rendered/downloaded via `URL.createObjectURL(blob)` (never raw `<img src>`).
  - Historical version renditions inspection (`?major=&minor=`), plus wiring `"Descargar original"` to the current `native` rendition.
  - Read-only technical metadata display from `detail.metadata.image` (`width`, `height`, `dpi`, `color_space`, `credits: { creator, copyright, credit, caption }`) preserving reserved `image` key on `PATCH` (filtering out custom property `image` on `image`/`ad` assets).
- **S3 (F17 — Artes publicitarias y aprobación opcional)**:
  - Internal booking artwork attachment and validation (`PUT /ad-bookings/{id}/art` with `{ asset_id }`, `GET /ad-bookings/{id}/art` showing delivered version, proportional grid fit status, and `in_review` / `ad_approval_note` errors for incompatible/encrypted/multipage/unmeasurable files).
  - Optional external approval request and evidence view (`POST /ad-bookings/{id}/approval` with `{ contact_name, contact_email }`, handling `409` cooldown and `503` SMTP relay failure, and `GET /ad-bookings/{id}/approval`).
  - Public route `/ad-approvals/$uid` (no internal session required, `/public/` added to `isPublicEndpoint` in `src/shared/api/client.ts`) implementing 2-step verification (`POST /public/ad-approvals/{uid}/verify` with 6-digit `code` -> short-lived Bearer token used for `GET /public/ad-approvals/{uid}`, `GET /public/ad-approvals/{uid}/content`, and `POST /public/ad-approvals/{uid}/decision` with `approved` | `rejected` and optional `comment`).
- **S4 (F18 — Búsqueda, bandejas y consultas guardadas)**:
  - `/search` workspace backed by `GET /search/assets` (AND filters: `brand_id`, `issue_id`, `section_id`, `state_id`, `asset_type`, `routed_to_user_id`, literal substring `q` and `advertiser_name`, inclusive dates `publication_date_from` and `publication_date_to`, relative `inbox` `'mine' | 'my_group'`, `limit` 1–100 default 50, `offset` default 0; reset `offset` on filter change and omit empty fields).
  - Saved queries CRUD + execution (`GET /saved-queries`, `POST /saved-queries` storing `filter_definition` without `limit`/`offset`, `GET /saved-queries/{id}`, `PATCH /saved-queries/{id}`, `DELETE /saved-queries/{id}`, `GET /saved-queries/{id}/results` executed as current user; admin-only `is_global: true`, owner/admin edit & delete permissions, group sharing via `shared_with_group_ids` where `[]` unshares).
- **S5 (F19 — Actualización en vivo)**:
  - Streaming `fetch` SSE client to `GET /events?brand_id&issue_id` with `Authorization: Bearer <access_token>` header (never URL token or native `EventSource`).
  - Wait for `event: ready` (`{"resync":true}`) on open/reconnect before refreshing visible queries.
  - Invalidate scoped queries on domain events (`asset.lock_changed`, `asset.state_changed`, `placement.changed`, `booking.changed`, `page.changed`).
  - Call `refreshSession()` on `event: auth_expired` / `401` before reconnecting, reconnect with progressive backoff on `event: resync`, stream drop, or `503`, and abort on unmount, scope change, or logout.

## Tasks

- [x] **T1** (S1, S2 | route: `inline` | trigger: none — sequential work unit | commit: `bf675d8`) — Implement F16 (`AssetRenditionsPanel.tsx`, `AssetsPage.tsx` integration, `"Descargar original"` wiring, `MetadataForm.tsx` reserved `image` guard, `client.ts` multipart stream handling, i18n keys) and verify test-first with `src/features/assets/__tests__/f16-renditions.test.tsx`. Verified GREEN (`f16-renditions.test.tsx` 3/3, `f11-f12-lock-state.test.tsx` 5/5; `npx tsc --noEmit` exit 0; `Risk: item 3` — extended `src/shared/api/client.ts`, `src/features/assets/pages/AssetsPage.tsx`, `src/features/assets/components/AssetMetadataForm.tsx`, and `src/shared/i18n/index.ts`).
- [x] **T2** (S1, S3 | route: `inline` | trigger: none — sequential work unit | commit: `382ddde`) — Implement F17 (`src/shared/api/client.ts` `/public/` guard, `BookingArtworkModal.tsx`, `AdvertisingPage.tsx` integration, `PublicAdApprovalPage.tsx`, `/ad-approvals/$uid` route in `router.tsx`, i18n keys) and verify test-first with `src/features/advertising/__tests__/f17-artwork-approval.test.tsx`. Verified GREEN (`f17-artwork-approval.test.tsx` 3/3, `advertising.test.tsx` 6/6; `npx tsc --noEmit` exit 0; `Risk: item 2` — updated `isPublicEndpoint` in `src/shared/api/client.ts` to preserve public verification bearer tokens on `/public/*`).
- [x] **T3** (S1, S4 | route: `inline` | trigger: none — sequential work unit) — Implement F18 (`SearchPage.tsx`, `/search` route in `router.tsx`, nav item in `AppShellLayout.tsx`, i18n keys) and verify test-first with `src/features/search/__tests__/f18-search-saved-queries.test.tsx`. Verified GREEN (`f18-search-saved-queries.test.tsx` 3/3; `npx tsc --noEmit` exit 0; `Risk: item 3` — extended `router.tsx`, `AppShellLayout.tsx`, and `i18n/index.ts`).
- [ ] **T4** (S1, S5 | route: `inline` | trigger: none — sequential work unit) — Implement F19 (`src/shared/api/liveEvents.ts`, `AppShellLayout.tsx` mount), verify test-first with `src/app/__tests__/f19-live-events.test.tsx`, run full `tsc`, `lint`, `build`, and `vitest` suite, and close Wave 4 logbook.

## Log

- **L1 (2026-11-18)**: "Hola, continuamos con la Ola 4 con F16 a F19 (imágenes/renditions, artes publicitarias y aprobación externa, búsqueda/consultas guardadas y stream SSE /events), seguimos sobre una nueva rama." — Branched `feat/c4-wave4-f16-f19` from `feat/c4-wave4-f11-f15` (`f5ebf33`). Engram mirror marked pending because `mem_current_project` returned an unresolved project (`.engram/config.json` missing `project_name`).
