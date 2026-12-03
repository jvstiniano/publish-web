Objective: Implement the Redacción module (InCopy-role web workspace) in `publish-web` per `docs/contrato_modulo_redaccion.md` across stages R1–R5 against the updated M2–M5 OpenAPI (`http://localhost:8000/openapi.json`), following Karpathy's 4 rules (think before coding, simplicity first, surgical changes, goal-driven execution) across multiple sessions.
Branch: feat/redaccion | Delivery strategy: ask-on-risk (forecast ~1,800 authored changed lines across T0–T5) | Test runner: npx vitest run | Engram mirror: odd/modulo-redaccion/tasks

## Specs

- **S1 (T0 — OpenAPI M2–M5 Sync & Baseline Compatibility)**:
  - Sync `openapi.json` from `http://localhost:8000/openapi.json` (136 paths including `/compose/fit`, `/compose/preview`, `/issue-pages/{page_id}/preview`, `/brands/{brand_id}/typography`, `/fonts/{font_id}/web-url`) and regenerate `src/shared/api/generated/`.
  - Update existing code/test fixtures (`BrandsPanel.tsx`, `f24-layout-catalog-artifacts.test.tsx`, `f24-placement-sync.test.tsx`, `f25-web-canvas-content.test.tsx`, `placements-fit.test.tsx`) to satisfy new `GridConfig`, `ApprovedAdRef`, and `PlacementRead` fields with zero regressions.
- **S2 (R1 — Fundaciones)**:
  - Code in `src/features/redaccion/`, sharing only `src/shared/` (**never** importing from `features/assets`; move reusable helpers to `shared/` first if needed).
  - Routes: `/redaccion` (inbox: tabs «Mis artículos» `GET /search/assets?inbox=mine&asset_type=article`, «Mi grupo» `inbox=my_group`, «Sección» `GET /assets?asset_type=article&section_id=…`, search `q`, `limit`/`offset` pagination, columns título, sección, páginas, estado, reservado por, vencimiento, double-click or `Enter` opens editor) and lazy route `/redaccion/articulos/$assetId` (full-screen read-only workspace shell using `GET /assets/{id}` with visible lock status: free → «Reservar», mine → «Continuar aquí», other → holder name & expiry).
  - Navigation entry in `AppShellLayout` (`Redacción` → `/redaccion`) and «Abrir en Redacción» (double-click / `Enter` / action button) from `/assets`, `/search`, and `/flatplan` (for article assets).
  - Acceptance: opening an article from `/assets`, `/search`, and `/flatplan` navigates to `/redaccion/articulos/$assetId` in read-only mode; component tests with MSW pass.
- **S3 (R2 — Editor y reserva)**:
  - Lazy-loaded TipTap editor per field in stacked order: `kicker`, `headline`, `standfirst`, `byline`, `body`, `highlights`, `captions`. Allowed schema: `paragraph`, `text`, `hardBreak`, and `heading` level 2 (intertítulo) only in `body` (no bold/italic/links).
  - Implicit checkout on first edit (`POST /assets/{id}/checkout` with `app_name: "publish-web/redaccion"`, `409` keeps text unchanged and shows holder), 5-min `heartbeat` (`409` → read-only without losing local text + copy option), «Devolver» (saves pending changes then `checkin`), `abort-checkout` only for system/brand admins with confirmation, `beforeunload` warning when active lock, and `BroadcastChannel` single-tab editing coordination.
  - Two-tier save (R-D1): user save (`Ctrl+S`, Devolver, state change → `PATCH /assets/{id}`) and local autosave every 2 min in `IndexedDB` (per article & user, recovery/discard banner on reopen, cleared on version save/checkin). Permanent save status indicator; local text never discarded on error.
  - Component tests with MSW + Playwright E2E flow.
- **S4 (R3 — Ajuste y vistas)**:
  - Always-visible fit bar (`POST /compose/fit` with draft `content_blocks`, 400 ms debounce, `AbortController`, out-of-order protection) showing lines used/available, `ΔL`, `overflow_chars`, status colors (`fits`/`overset`/`short`), `estimated` fallback, and «Sin ubicar» local char/word counts.
  - Two tabbed views: «Artículo» (default, local editor with approximate brand catalog styles via `GET /brands/{brand_id}/typography` + `GET /fonts/{id}/web-url` with `403`/`422` fallback) and «Maqueta» (`GET /issue-pages/{id}/preview` with `ETag`/`If-None-Match` + `POST /compose/preview` debounced 1.5 s, `503` graceful fallback, `404` reload placement). No Galera view (R-D5).
- **S5 (R4 — Revisión)**:
  - Always-on track changes (R-D2, R-D4): `insertion`/`deletion` marks without client-invented `id`/`user_id`/`created_at`; default «Ocultar cambios» toggle; read-only «Cambios» panel (list by author/date, author filter, jump to mark, no Accept/Reject buttons).
  - «Notas» panel (`/annotations`, create/edit/delete/resolve/reopen, refresh on open/save/tab focus, graceful unanchored notes).
  - «Historial» panel (`/assets/{id}/versions`, `/versions/diff`, `/restore` requiring own checkout).
  - «Enviar a…» workflow menu (`GET /workflow-states/{state_id}/transitions`, save pending changes before `POST /assets/{id}/state`, handle `409`).
- **S6 (R5 — Fluidez)**:
  - Proposed keyboard shortcuts (§7: `Ctrl+S`, `Alt+Shift+R`/`D`, `Alt+1`/`2`, `Ctrl+Shift+E`, `Alt+Shift+N`, `Alt+Shift+2`, `Alt+↓`/`↑`).
  - Visible-row fit column in `/redaccion` inbox (`GET /assets/{id}/fit` non-blocking).
  - Live events integration (§4.12: `asset.content_changed`, `asset.lock_changed`, `asset.state_changed`, `placement.changed`, `page.changed`, `ready` reconnect resync).
  - Accessibility pass & end-to-end polish.

## Tasks

- [x] **T0** (S1 | route: `inline` | commit: `dff8f0c`) — Sync `openapi.json` (M2–M5, 136 paths), regenerate SDK, and fix `GridConfig`/`ApprovedAdRef`/`PlacementRead` type compatibility in `BrandsPanel.tsx` and flatplan tests. Verified GREEN (`npx tsc -b --noEmit` exit 0; `npm run lint` exit 0; 4 affected flatplan test files 13/13 passed). Risk: none.
- [x] **T1** (S2 | route: `inline` | commit: pending) — **R1 Fundaciones**: Created `src/features/redaccion/` (`constants.ts`, `RedaccionInboxPage.tsx`, `RedaccionEditorPage.tsx`, `LazyRedaccionEditor.tsx`), wired `/redaccion` and lazy `/redaccion/articulos/$assetId`, added sidebar nav item, and wired «Abrir en Redacción» in `/assets`, `/search`, and `/flatplan` (`PagePlacementsPanel`). Verified GREEN (`r1-redaccion-foundations.test.tsx` 3/3, `assets.test.tsx` 4/4, `f18-search-saved-queries.test.tsx` 3/3, `placements-fit.test.tsx` 3/3; `npm run lint` exit 0; `npm run build` exit 0 with split `RedaccionEditorPage` chunk). Risk: none.
- [ ] **T2** (S3 | route: `inline` | commit: pending) — **R2 Editor y reserva**: Install TipTap, build multi-field schema-constrained editor, implicit checkout/heartbeat/checkin/abort-checkout, `BroadcastChannel` tab lock, `IndexedDB` autosave + user save, and MSW + E2E tests.
- [ ] **T3** (S4 | route: `inline` | commit: pending) — **R3 Ajuste y vistas**: Fit bar (`POST /compose/fit`), brand typography/web-font loader, and Artículo / Maqueta views (`POST /compose/preview`, `GET /issue-pages/{id}/preview`), plus MSW tests.
- [ ] **T4** (S5 | route: `inline` | commit: pending) — **R4 Revisión**: Always-on track changes & Cambios panel, Notas panel, Historial panel (versions/diff/restore), Enviar a… workflow menu, plus MSW tests.
- [ ] **T5** (S6 | route: `inline` | commit: pending) — **R5 Fluidez**: Keyboard shortcuts, non-blocking inbox fit column, live events (§4.12), accessibility polish, and verification tests.

## Log

- **L1 (2026-12-02)**: User prompt verbatim: `"Hola, te cuento que tenemos el contrato del nuevo modulo de Redacción en docs/contrato_modulo_redaccion.md asi que a por ello, ten en mente las 4 reglas de karpathy para el desarrollo de software."` Follow-up verbatim: `"openapi.json esta listo en http://localhost:8000 para avanzar en orden y podemos preparar plan de implementacion si es necesario, aunque el contrato esta claro meparece. Y tambien podemos dosificar en varias sesiones de trabajo"`.
- **L2 (2026-12-03)**: Created branch `feat/redaccion` from `main`. Synced `openapi.json` from `http://localhost:8000/openapi.json` (136 paths, all M2–M5 endpoints present) and regenerated `src/shared/api/generated/`. `npx tsc -b --noEmit` identified 11 compatibility errors across `BrandsPanel.tsx` (`GridConfig`) and 4 flatplan test fixtures (`ApprovedAdRef`, `PlacementRead`). Committed T0 as `dff8f0c`.
- **L3 (2026-12-03)**: Completed T1 (R1 Fundaciones): `src/features/redaccion/` with zero imports from `features/assets`, `/redaccion` inbox (`mine`/`my_group`/`section`), lazy full-screen `/redaccion/articulos/$assetId` read-only workspace showing lock status (`Reservar` / `Continuar aquí` / locked-by-other), nav entry in `AppShellLayout`, and «Abrir en Redacción» from `/assets`, `/search`, and `/flatplan` placements. Verified GREEN (`tsc -b`, `eslint .`, `vite build` with lazy `RedaccionEditorPage` chunk, and 4 test files 13/13 passed). Next: T2 (R2 Editor y reserva — install TipTap, multi-field schema-constrained editor, checkout/heartbeat/checkin, `BroadcastChannel`, `IndexedDB` autosave).
