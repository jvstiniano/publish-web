Objective: Implement MyPublish «Conecta» web client Wave 4 features F11–F15 (`docs/contrato_cliente_web.md`) against `publish-api` (`http://localhost:8000`).
Branch: feat/c4-wave4-f11-f15 | Delivery strategy: ask-on-risk | Test runner: npx vitest run | Engram mirror: pending (`mem_current_project` returned empty project due to `.engram/config.json` validation: `project_name is required`)
Forecast authored changed lines: ~2,800 lines across T1–T4 (work-unit commits per feature slice).

## Specs

- **S1 (User Scope)**: "Continuamos con la implementación delcontrato en docs/contrato_cliente_web.md correspondiente a la Ola 4, en esta sesión avanzamos con las features F11 al F15"
- **S2 (OpenAPI Wave 4 & Shared Infrastructure)**:
  - Update `openapi.json` from `http://localhost:8000/openapi.json` (authorized by user: "Autorizado") and regenerate `src/shared/api/generated/` with `npm run api:generate`.
  - Extend `src/shared/api/problem.ts` and `src/shared/ui/ProblemAlert.tsx` for RFC 9457 Wave 4 conflict metadata (`code`, `user_id`, `full_name`, `locked_at`, `from_state_id`, `to_state_id`).
  - Add `useIsBrandAdmin(brandId)` in `src/shared/permissions/usePermissions.ts`, `TRACK_CHANGES_AUTHOR_PALETTE` + `getAuthorTrackChangesColor(userId)` in `src/shared/ui/theme/color.ts`, and `es`/`en` translations in `src/shared/i18n/index.ts`.
- **S3 (F11 Check-out/Check-in & F12 State Engine)**:
  - `AssetLockBar`: automatic `POST /assets/{asset_id}/checkout` when editable, periodic `POST /assets/{asset_id}/heartbeat` at half remaining TTL, `POST /assets/{asset_id}/checkin`, admin `POST /assets/{asset_id}/abort-checkout`, and `409 asset_locked` read-only alert (`"Bloqueado por {full_name} desde {locked_at}"`).
  - Retry `checkout` once when `PATCH /assets/{asset_id}` or `POST /assets/{asset_id}/versions/{version_id}/restore` fails with `409 asset_not_checked_out`, preserving local draft if re-checkout fails with `asset_locked`.
  - `AssetStateTransitionBar`: list valid transitions (`GET /workflow-states/{state_id}/transitions` + `next_state_id` as forward) filtered by `change_state_forward` / `change_state_backward`, optional `comment` (`maxLength={255}`), `POST /assets/{asset_id}/state`, `is_closed` & routing indicators, and invalidations (`readAsset`, `listVersions`, `listAssets`, plus `409 invalid_transition` reload).
- **S4 (F13 Placements & Write-to-Fit)**:
  - `AssetFitBar`: `GET /assets/{asset_id}/fit`, `placed_page_range` badge, per-frame capacity/overset pills, and status alerts (`overset` in `alerta`, `short` in `sol`, `fits` in `globo`, `null` neutral).
  - `PagePlacementsPanel` integrated into `PageDetailDrawer`: proportional `--mp-paper` canvas (`#FFFFFF` / `--mp-paper-ink`), `GET/POST /issue-pages/{page_id}/placements`, `PATCH/DELETE /placements/{placement_id}` (resize, move page, delete) gated by `edit_geometry` on page context, invalidating `listPlacements`, `readAssetFit`, `readAsset`, and `listAssets`.
  - Update `FlatplanCanvas.tsx` mutations (`reorder`, `insert`, `delete`, `assign`) to invalidate `readAsset`, `listAssets`, `readAssetFit`, and `listPlacements`.
- **S5 (F14 Sticky Notes, Messages & Article `tracked_changes`)**:
  - `StructuredBlockEditor`: preserve `tracked_changes` across block edits, exclude `tracked_changes` from `localStats`, render deterministic 12-color author marks (`insert` 18% tint + 2px underline; `delete` strikethrough), and allow adding/accepting/rejecting marks when editable.
  - `AnnotationsPanel` (`POST/GET/PATCH/DELETE /annotations`, `resolve`, `reopen`) with client-side expired note toggle, `recipient_user_id` for `user_message`, anchors (mm on page vs paragraph/char offset on asset), and `409 annotation_already_resolved` / `annotation_not_resolved` feedback. Integrated in `AssetsPage`, `PageDetailDrawer`, and `AdvertisingPage`.
  - `AnnotationsInboxPage` (`/annotations`) with `inbox` (`recipient=me`), `sent` (`author=me`), and `all` tabs.
- **S6 (F15 Trash & Navigation Wiring)**:
  - `TrashPage` (`/trash`): `GET /trash` filtered by brand/issue/asset_type, retention badges (`purge_after` vs `has_permanent_version`), `POST /trash/{asset_id}/restore` (gated by `delete`), and irreversible `DELETE /trash/{asset_id}` confirmation modal (gated by system/brand admin).
  - Register `/annotations` and `/trash` in `src/app/router.tsx` and `src/app/shell/AppShellLayout.tsx`.

## Tasks

- [x] **T1** (S1, S2, S3 | route: `inline` | trigger: none — sequential work unit | commit: `1158542`) — Update `openapi.json`, run `npm run api:generate`, extend shared helpers (`problem.ts`, `ProblemAlert.tsx`, `usePermissions.ts`, `color.ts`, `i18n/index.ts`), implement F11 (`useAssetLock`, `AssetLockBar`) & F12 (`AssetStateTransitionBar`) in `AssetsPage.tsx` and `AssetVersionsPanel.tsx`, and verify test-first with `f11-f12-lock-state.test.tsx`. Verified GREEN (`problem.test.ts` 6/6, `f11-f12-lock-state.test.tsx` 5/5, `assets.test.tsx` 4/4; `npx tsc --noEmit` exit 0; `npm run lint` exit 0; `Risk: item 3` — extended `problem.ts`, `ProblemAlert.tsx`, `usePermissions.ts`, `AssetsPage.tsx`, `AssetVersionsPanel.tsx`, and `i18n/index.ts`).
- [x] **T2** (S1, S4 | route: `inline` | trigger: none — sequential work unit | commit: `8c16607`) — Implement F13 `AssetFitBar` and `PagePlacementsPanel`, integrate into `AssetsPage.tsx`, `AssetVersionsPanel.tsx`, `PageDetailDrawer.tsx`, and `FlatplanCanvas.tsx`, and verify test-first with `placements-fit.test.tsx`. Verified GREEN (`placements-fit.test.tsx` 3/3, `flatplan.test.tsx` 3/3; `npx tsc --noEmit` exit 0; `npm run lint` exit 0; `Risk: item 3` — extended `PageDetailDrawer.tsx` and `FlatplanCanvas.tsx`).
- [x] **T3** (S1, S5 | route: `inline` | trigger: none — sequential work unit | commit: `d0006ac`) — Extend `StructuredBlockEditor.tsx` with `tracked_changes`, implement `AnnotationsPanel` and `AnnotationsInboxPage`, integrate into `AssetsPage.tsx`, `PageDetailDrawer.tsx`, and `AdvertisingPage.tsx`, and verify test-first with `annotations.test.tsx`. Verified GREEN (`annotations.test.tsx` 3/3, `assets.test.tsx` 4/4, `flatplan.test.tsx` 3/3, `advertising.test.tsx` 6/6; `npx tsc --noEmit` exit 0; `npm run lint` exit 0; `Risk: item 3` — extended `StructuredBlockEditor.tsx`, `AssetsPage.tsx`, `PageDetailDrawer.tsx`, and `AdvertisingPage.tsx`).
- [x] **T4** (S1, S6 | route: `inline` | trigger: none — sequential work unit) — Implement `TrashPage`, register `/annotations` and `/trash` in `router.tsx` and `AppShellLayout.tsx`, verify test-first with `trash.test.tsx`, and run full verification (`npm run lint`, `npm run build`, `npx vitest run --no-file-parallelism`). Verified GREEN (`trash.test.tsx` 3/3; `npm run lint` exit 0; `npm run build` exit 0; `npx vitest run --no-file-parallelism` 17/17 files, 62/62 tests passed; `Risk: item 3` — extended `router.tsx` and `AppShellLayout.tsx` navigation routes).

## Log

- **L1 (2026-11-18)**: "Continuamos con la implementación delcontrato en docs/contrato_cliente_web.md correspondiente a la Ola 4, en esta sesión avanzamos con las features F11 al F15" — Created branch `feat/c4-wave4-f11-f15` from `main` (`4cce467`).
- **L2 (2026-11-18)**: "Autorizado" — User authorized updating `openapi.json` from `http://localhost:8000/openapi.json` and regenerating the OpenAPI client.
- **L3 (2026-11-18)**: Completed Wave 4 F11–F15 across `T1` (`1158542`), `T2` (`8c16607`), `T3` (`d0006ac`), and `T4`. Full verification after final edit: `npm run lint` (0 errors), `npm run build` (`tsc -b && vite build` exit 0), `npx vitest run --no-file-parallelism` (17/17 files, 62/62 tests passed). Remaining Wave 4 scope (F16–F19) deferred for next session per user scope.
