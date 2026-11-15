Objective: Implement MyPublish «Conecta» web client Stage C3 (Wave 3: F08 Core Assets & Dossiers, F09 Permissions Matrix, F10 Native Ad Bookings & Ad Space) against `publish-api` (`http://localhost:8000`).
Branch: feat/c3-wave3 | Delivery strategy: ask-on-risk | Test runner: npx vitest run | Engram mirror: pending (`mem_current_project` returned empty project due to `.engram/config.json` validation: `project_name is required`)
Forecast authored changed lines: ~3,200 lines across T1–T3 (work-unit commits per feature slice).

## Specs

- **S1 (User Scope)**: "Continuamos con la implementación de la Etapa C3 (Ola3)"
- **S2 (F09 — Permissions Matrix)**:
  - Access profiles ABM (`/access-profiles`) already available in `AccessProfilesPanel` and integrated alongside the remaining F09 panels inside `PropertiesAdminPage` (`/admin/access-profiles` and `/admin/properties`).
  - Brand authorizations matrix (`GET/POST /brands/{brand_id}/authorizations?group_id&issue_id&section_id&state_id`, `PATCH/DELETE /brands/{brand_id}/authorizations/{authorization_id}`) displaying `<All>` explicitly when `issue_id`, `section_id`, or `state_id` is `null`, with `422` field error mapping and `409` `ProblemAlert`.
  - Brand admins management (`GET /brands/{brand_id}/admins`, `PUT/DELETE /brands/{brand_id}/admins/{group_id}`).
  - Effective permissions inspector (`GET /brands/{brand_id}/effective-permissions?user_id&issue_id&section_id&state_id`) showing granted flags across the closed 8-permission catalog (`listed`, `read`, `edit`, `edit_geometry`, `change_state_forward`, `change_state_backward`, `delete`, `download_original`).
- **S3 (F08 — Core Assets & Dossiers)**:
  - Assets list & detail workspace (`/assets`, `GET/POST /assets`, `GET/PATCH/DELETE /assets/{asset_id}`) with filters (`section_id`, `state_id`, `asset_type`) and Tabler asset-type icons (`dossier`: `IconFolders`, `article`: `IconArticle`, `image`: `IconPhoto`, `layout`: `IconLayout`, `ad`: `IconAd2`, `task`: `IconChecklist`, `template`: `IconTemplate`).
  - Structured block editor (`StructuredBlockEditor`) supporting `article` (`kicker`, `headline`, `standfirst`, `body: string[]` with `--mp-font-editorial` 17px, `highlights: string[]`, `byline`, `captions: string[]`), `image` (`caption`, `credit`), `task` (`description`), `dossier` (`summary`), and empty `{}` for `layout`/`ad`/`template`, replacing full `content_blocks` and `metadata` on `PATCH /assets/{asset_id}`.
  - Controlled dynamic `metadata` form (`AssetMetadataForm`) generated from F07 `CustomPropertyRead` definitions grouped by `ui_group_tab` and ordered by `sort_order`.
  - Version history timeline (`GET /assets/{asset_id}/versions`) rendered along "el hilo", unified diff (`GET /assets/{asset_id}/versions/diff?from_version_id&to_version_id`) marking `+`/`-` with `globo`/`alerta` tints, and version restore (`POST /assets/{asset_id}/versions/{version_id}/restore`) creating a new minor version immediately visible in history.
  - Dossiers workspace (`/dossiers`, `DossierMembersTasksPanel`): link/unlink members (`GET/POST/DELETE /assets/{asset_id}/members`, handling `409` duplicate), create tasks (`POST /assets/{asset_id}/tasks` routed to user XOR group with graceful `403` fallback for `/users`/`/groups`), and manage additional issues (`GET/POST/DELETE /assets/{asset_id}/issues`).
  - Effective permissions (`usePermissions`) governing UI actions (disabling `edit`, `delete`, `download_original`, restore, or state indicators with tooltip `"Sin permiso para …"` when lacking permission, while letting API `403` govern).
- **S4 (F10 — Ad Bookings & Ad Space)**:
  - Pure ad grid math & status helpers (`adGrid.ts`: bounds check, placement overlap detection, valid next status step `placed -> art_received -> in_review -> approved`, visual metadata).
  - Ad bookings ABM (`GET/POST /issues/{issue_id}/ad-bookings?status&assigned_page_id`, `PATCH /ad-bookings/{booking_id}`, `POST /ad-bookings/{booking_id}/cancel`, `POST /ad-bookings/{booking_id}/status`) offering only the single next valid status step along "el hilo".
  - Interactive page ad-space grid (`PageAdGridCanvas`, `GET /issue-pages/{page_id}/ad-space`) showing `occupied_modules / total_modules`, `remaining_modules`, and `mm²` metrics, status visuals (`reserved` with `.mp-hatch` and dotted `sol`, `placed` `sol`, `art_received` `cielo`, `in_review` `conecta`, `approved` `globo` + check, `cancelled` hidden by default), `PUT /ad-bookings/{booking_id}/placement`, `DELETE /ad-bookings/{booking_id}/placement` (only from `placed`), `409` overlap border highlight + `ProblemAlert`, and invalidation of `readAdSpace` + `listBookings`.
  - Wire `/assets`, `/dossiers`, and `/advertising` in `src/app/router.tsx`.

## Tasks

- [x] **T1** (S1, S2 | route: `inline` | trigger: none — sequential work unit) — Add Stage C3 `es`/`en` translations in `src/shared/i18n/index.ts`, implement F09 `AuthorizationsPanel`, `BrandAdminsPanel`, and `EffectivePermissionsInspector` in `src/features/access/components/`, integrate them into `PropertiesAdminPage.tsx`, and verify test-first with MSW (`src/features/access/__tests__/access.test.tsx`). Verified: 6/6 tests pass (`access.test.tsx` + `properties.test.tsx`), `eslint` 0 errors, `tsc` 0 errors (`Risk: item 3` — extended `PropertiesAdminPage` tab contract and shared `i18n` keys).
- [x] **T2** (S1, S3 | route: `inline` | trigger: none — sequential work unit) — Implement F08 `constants.ts`, `AssetTypeIcon`, `StructuredBlockEditor`, `AssetMetadataForm`, `AssetVersionsPanel`, `DossierMembersTasksPanel`, `AssetsPage`, and `DossiersPage` in `src/features/assets/`, test-first with MSW (`src/features/assets/__tests__/assets.test.tsx`). Verified GREEN (`npx vitest run src/features/assets/__tests__/assets.test.tsx` 4/4 passed; `npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run lint` exit 0).
- [ ] **T3** (S1, S4 | route: `inline` | trigger: none — sequential work unit) — Implement F10 `adGrid.ts`, `PageAdGridCanvas`, and `AdvertisingPage` in `src/features/advertising/`, wire `/assets`, `/dossiers`, and `/advertising` in `src/app/router.tsx`, test-first with unit + MSW component tests (`src/features/advertising/__tests__/advertising.test.tsx`), and run full `npm run lint`, `npm test`, and `npm run build`.

## Log

- **L1 (2026-11-15)**: "Continuamos con la implementación de la Etapa C3 (Ola3)" — Branched `feat/c3-wave3` from `main` (`f8b2e72`).
