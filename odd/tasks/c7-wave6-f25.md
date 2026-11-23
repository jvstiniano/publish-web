Objective: Implement MyPublish «Conecta» web client Wave 6 feature F25 — Web Layout Editor & Web PDF (`docs/contrato_cliente_web.md` §5 Ola 6 F25 & §7 Stage C7) against publish-api (`http://localhost:8000`).
Branch: feat/c7-wave6-f25 | Delivery strategy: ask-on-risk | Test runner: npx vitest run | Engram mirror: odd/c7-wave6-f25/tasks (pending — `.engram/config.json` missing `project_name`)

## Specs

- **S1 (User Scope & Authorization)**:
  - Implement Wave 6 feature F25 (`Maquetador web y PDF web`) per `docs/contrato_cliente_web.md` §5 Ola 6 F25 & §7 Stage C7.
  - OpenAPI (`openapi.json`) and SDK (`src/shared/api/generated/`) are already synced with all F25 endpoints and schemas.
- **S2 (F25 Utilities, F19 SSE Invalidation & i18n)**:
  - Provide `src/features/flatplan/utils/webCanvas.ts`: `CANVAS_DRAFT_MAX_BYTES` (1 MiB), `CANVAS_RESERVATION_RENEW_MS` (12 min), `isCanvasDraftEmpty`, `validateCanvasDraftState` (compact JSON ≤ 1 MiB and no NUL chars), `isReadOnlyChangeStateCode` (`IM_Cambio` / `IF_Cambio`), `isWebPdfCurrentForDocument` (Gap B8: latest version AND `is_output_trigger` state), `fetchWebPdfBlob` (`parseAs: 'blob'`), and `downloadWebPdfBlob` (`page-{pageId}-v{major}.{minor}.pdf` via `URL.createObjectURL`).
  - Update `src/shared/api/liveEvents.ts`: `asset.state_changed` also invalidates `readFlatplan` and `readPage` (Gap B7); `placement.changed` invalidates `readCanvasLinkedAssets`; `booking.changed` invalidates `readCanvasAds`; `page.changed` invalidates `readCanvas`, `readCanvasLinkedAssets`, and `readCanvasAds`.
  - Add Spanish and English i18n keys under `indesignDoc` and `webCanvas` in `src/shared/i18n/index.ts`.
- **S3 (InDesign Document & Web PDF Viewer — `layout_engine = indesign`)**:
  - Render `PageInDesignDocumentPanel` inside `PageDetailDrawer` when `page.layout_engine === 'indesign'`: document summary, version list/selector, state badge, page previews via `readRenditionContent` with graceful `403` fallback on `GET /assets/{id}/renditions` (Gap B6), and `GET /layout-documents/{asset_id}/versions/{major}/{minor}/web-pdfs`.
  - Handle all `OutputRead.status` values: `ready` (authenticated download/open only when `isWebPdfCurrentForDocument` is true; otherwise warn as non-current per Gap B8), `failed` (alert with `failure_code` & `failure_message` + InDesign retry guidance), `pending` ("Generando PDF web" with 5s polling per Gap B7), `not_required` (hidden).
- **S4 (Web Canvas Editor — `layout_engine = web_canvas`)**:
  - Dedicated route `/flatplan/pages/$pageId/canvas` with launcher button from `PageDetailDrawer` when `page.layout_engine === 'web_canvas'`.
  - Reservation lifecycle (`PUT/DELETE /canvas/reservation`): acquire on mount, renew every 12 min, release on unmount/button; enter read-only mode on `409` (other user's active reservation) or `403`.
  - Draft persistence with `revision` (`PUT /canvas`): proportional mm canvas surface + structured/JSON draft editor (never copying article text or image data); on `409` preserve local `draftState` and allow reloading server state and re-saving or discarding.
  - Initial template application (`PUT /canvas/template`): only on empty draft using active `full_page` templates with `engine_type` `web_canvas` or `hybrid`, handling `409` and `422`.
- **S5 (Linked Assets, Frame Placement/Adjustment & Approved Ads in Web Canvas)**:
  - Place articles & images (`POST /canvas/placements`) with `revision` and `reservation_id`, handling `409` (`asset_locked`, duplicate `element_guid`, first-placement conditions) and `403`/`422`, invalidating `listPlacements`, `readCanvasLinkedAssets`, and for images `readAsset`/`listAssets`.
  - Adjust editorial frames (`PATCH /canvas/placements/{placement_id}`) sending `revision`, `reservation_id`, and `updated_at`; keep `ad_slot` frames and `IM_Cambio`/`IF_Cambio` assets strictly read-only.
  - Linked assets list (`GET /canvas/linked-assets`) showing version and article `fit` (`char_capacity`, `overset_chars`) and read-only `IM_Cambio`/`IF_Cambio` badge.
  - Approved ads (`GET /canvas/ads`) rendered on the mm canvas and sidebar in read-only mode.

## Tasks

- [x] **T1** (S1, S2 | route: `inline` | commit: `94cd8b8`) — Implemented `src/features/flatplan/utils/webCanvas.ts`, updated F19 SSE mappings in `src/shared/api/liveEvents.ts`, extended `src/shared/i18n/index.ts`, added `web-canvas-utils.test.ts`, and updated `f19-live-events.test.tsx`. Verified GREEN (`vitest` 2/2 files, 10/10 tests passed; `npx tsc -b --noEmit` exit 0; `npm run lint` exit 0, 0 warnings).
- [x] **T2** (S1, S3 | route: `inline` | commit: `8fd4e71`) — Implemented `src/features/flatplan/components/PageInDesignDocumentPanel.tsx` and integrated `"InDesign / PDF web"` tab into `src/features/flatplan/components/PageDetailDrawer.tsx`. Verified GREEN (`vitest` 2/2 files: `f25-indesign-web-pdf.test.tsx` 8/8 passed + `f24-placement-sync.test.tsx` 4/4 passed; `npx tsc -b --noEmit` exit 0; `npm run lint` exit 0, 0 warnings).
- [x] **T3** (S1, S4 | route: `inline`) — Added `buildWebCanvasPath` to `src/features/flatplan/utils/webCanvas.ts`, `/flatplan/pages/$pageId/canvas` route in `src/app/router.tsx`, `"Abrir maquetador web"` launcher in `PageDetailDrawer.tsx`, `WebCanvasPage.tsx`, and `WebCanvasEditor.tsx`. Verified GREEN (`f25-web-canvas-editor.test.tsx` 5/5 passed; `flatplan.test.tsx` 3/3 passed; `f24-placement-sync.test.tsx` 4/4 passed; `npx tsc -b --noEmit` exit 0; `npm run lint` exit 0, 0 warnings).
- [ ] **T4** (S1, S5 | route: `inline`) — Implement `WebCanvasContentSidebar.tsx` and `WebCanvasFrameInspector.tsx`, integrate canvas frames & ads into `WebCanvasEditor.tsx`, verify with `f25-web-canvas-content.test.tsx`, and run full verification gate.

## Log

- **L1 (2026-11-23)**: User prompt verbatim: `"Hola, seguimos con el plan de implementación de F25 (Maquetador web y PDF web)"` followed by `"arrancamos con el plan"`. Created branch `feat/c7-wave6-f25` from `feat/c6-wave6-f24` preserving uncommitted `docs/contrato_cliente_web.md`.
- **L2 (2026-11-23)**: Completed T1 (`webCanvas.ts`, `liveEvents.ts` F25 SSE + Gap B7 `readFlatplan`/`readPage` on `asset.state_changed`, `i18n/index.ts` `indesignDoc` & `webCanvas`, `web-canvas-utils.test.ts`, `f19-live-events.test.tsx`). Risk: none. Verified GREEN (`vitest` 2/2 files, 10/10 tests; `tsc` exit 0; `lint` exit 0). Next: T2 (InDesign Document & Web PDF viewer).
- **L3 (2026-11-23)**: Recorded T1 commit `94cd8b8`. Completed T2 (`PageInDesignDocumentPanel.tsx`, `PageDetailDrawer.tsx` `"InDesign / PDF web"` tab, `f25-indesign-web-pdf.test.tsx`). Risk: none. Verified GREEN (`f25-indesign-web-pdf.test.tsx` 8/8 passed; `f24-placement-sync.test.tsx` 4/4 passed; `tsc` exit 0; `lint` exit 0). Next: T3 (Web Canvas Editor route, reservation, draft, and template).
- **L4 (2026-11-23)**: Recorded T2 commit `8fd4e71`. Completed T3 (`webCanvas.ts` `buildWebCanvasPath`, `WebCanvasPage.tsx`, `WebCanvasEditor.tsx`, `PageDetailDrawer.tsx` `"Abrir maquetador web"`, `FlatplanCanvas.tsx`/`FlatplanPage.tsx`/`router.tsx`, `f25-web-canvas-editor.test.tsx`). Risk: none. Verified GREEN (`f25-web-canvas-editor.test.tsx` 5/5 passed; `flatplan.test.tsx` 3/3 passed; `f24-placement-sync.test.tsx` 4/4 passed; `tsc` exit 0; `lint` exit 0). Next: T4 (Linked assets, frame placement/adjustment, and approved ads).
