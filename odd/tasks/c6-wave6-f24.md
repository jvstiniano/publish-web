Objective: Implement MyPublish «Conecta» web client Wave 6 feature F24 — Layout Connector (`docs/contrato_cliente_web.md` §5 Ola 6 F24 & §7 Stage C6) against publish-api (`http://localhost:8000`).
Branch: feat/c6-wave6-f24 | Delivery strategy: single-pr | Test runner: npx vitest run | Engram mirror: odd/c6-wave6-f24/tasks (pending — `.engram/config.json` missing `project_name`)

## Specs

- **S1 (User Scope & Authorization)**:
  - Implement Wave 6 feature F24 (`Conector de Maquetación`) per `docs/contrato_cliente_web.md`.
  - API running at `http://localhost:8000` with user authorization to fetch `GET http://localhost:8000/openapi.json`.
- **S2 (OpenAPI F24 Sync, Artifact Helpers & F19 SSE Invalidation)**:
  - Sync `openapi.json` from `http://localhost:8000/openapi.json` and regenerate `src/shared/api/generated/` via `npm run api:generate`.
  - Provide authenticated artifact fetch/download utilities (`layoutArtifacts.ts`) using `parseAs: 'blob'` + `URL.createObjectURL` with cleanup, treating `404` as `{ status: 'missing' }` (empty placeholder, never an error) and downloading PDFs as `page-{page_id}.pdf`.
  - Align custom `pageArtifactQueryKey` with `invalidateQueryById(queryClient, opId)` so F19 `page.changed` and uploads invalidate cleanly.
  - Wire F19 SSE `page.changed` -> layout content & artifact queries, and `booking.changed` -> layout content query (`approved_ads`).
- **S3 (Page Catalog & Page Artifacts UI)**:
  - `PageLayoutCatalogSection`: requires `read` on the page; queries `GET /issue-pages/{page_id}/layout/content` with paginated dossiers (`limit`/`offset`, `PaginationFooter`) and unpaginated `approved_ads` with F16 versioned rendition previews/PDF downloads.
  - `PageArtifactsSection`: displays `preview` (authenticated object URL) and `pdf` (size/MIME, download `page-{id}.pdf`, open in tab), showing empty placeholders on `404`; uploads (`PUT /issue-pages/{page_id}/layout/artifacts/{kind}`) gated on `edit_geometry`, handling `403`, `413`, and `422` cleanly.
- **S4 (Atomic Placement Sync & PageDetailDrawer Integration)**:
  - `PagePlacementSyncSection`: atomic batch sync (`PUT /issue-pages/{page_id}/layout/placements`) of 1–200 frames keyed by `element_guid`, preserving omitted frames, idempotent on network retry, no asset check-out required, handling `409` / `422` / `403` without mutating cached placements, and invalidating `listPlacements`, `readAssetFit`, `readAsset`, and `listAssets`.
  - `PageLayoutConnectorPanel` integrated as a new `"Maquetación"` tab in `PageDetailDrawer.tsx`.

## Tasks

- [x] **T1** (S1, S2 | route: `inline` | commit: `ffeb2fd`) — Sync `openapi.json`, run `npm run api:generate`, update 5 `StateRead` fixtures (`advance_on_first_placement: false`), implement `src/features/flatplan/utils/layoutArtifacts.ts`, update `src/shared/api/liveEvents.ts`, extend `src/shared/i18n/index.ts`, and verify with `layout-artifacts.test.ts` + `f19-live-events.test.tsx`. Verified GREEN (`vitest` 4/4 files, 17/17 tests passed; `npx tsc -b --noEmit` exit 0; `npm run lint` exit 0, 0 warnings).
- [x] **T2** (S1, S3 | route: `inline` | commit: `0df9a2a`) — Implement `PageLayoutCatalogSection.tsx` and `PageArtifactsSection.tsx`, and verify with `f24-layout-catalog-artifacts.test.tsx`. Verified GREEN (`vitest` 1/1 file, 3/3 tests passed; `npx tsc -b --noEmit` exit 0; `npm run lint` exit 0, 0 warnings).
- [x] **T3** (S1, S4 | route: `inline`) — Extract `src/features/flatplan/utils/placementSync.ts`, implement `PagePlacementSyncSection.tsx` and `PageLayoutConnectorPanel.tsx`, integrate `"Maquetación"` tab in `PageDetailDrawer.tsx`, and verify with `f24-placement-sync.test.tsx` + full verification gate (`npx tsc -b --noEmit` exit 0; `npm run lint` exit 0, 0 warnings; `npm run build` exit 0; `npx vitest run --no-file-parallelism` 29/29 files, 100/100 tests passed).

## Log

- **L1 (2026-11-23)**: Created branch `feat/c6-wave6-f24` from `main` (`a24d630`). User confirmed API is running at `http://localhost:8000` and authorized starting F24 (T1).
- **L2 (2026-11-23)**: Completed T1 (`ffeb2fd`) and T2 (`0df9a2a`). Verified `GET /issue-pages/{page_id}/layout/content`, `GET/PUT /issue-pages/{page_id}/layout/artifacts/{kind}`, F16 versioned ad artwork previews, and F19 SSE invalidations (`readContent`, `readArtifact`).
- **L3 (2026-11-23)**: Completed T3 (`PagePlacementSyncSection.tsx`, `placementSync.ts`, `PageLayoutConnectorPanel.tsx`, `PageDetailDrawer.tsx` `"Maquetación"` tab, `f24-placement-sync.test.tsx`). Full verification after final source edit: `npx tsc -b --noEmit` (exit 0), `npm run lint` (exit 0, 0 errors/warnings), `npm run build` (exit 0), and `npx vitest run --no-file-parallelism` (29/29 files, 100/100 tests passed).
