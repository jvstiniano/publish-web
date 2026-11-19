Objective: Implement MyPublish «Conecta» web client Wave 5 feature F20 — Production Deadlines & Alerts (docs/contrato_cliente_web.md) against publish-api (http://localhost:8000).
Branch: feat/c5-wave5-f20 | Delivery strategy: single-pr | Test runner: npx vitest run | Engram mirror: odd/c5-wave5-f20/tasks (pending — .engram/config.json missing project_name)
Forecast authored changed lines: ~1,300 lines across T1–T3 (excluding generated OpenAPI artifacts; work-unit commits per slice on feat/c5-wave5-f20).

## Specs

- **S1 (User Scope & Authorization)**:
  - "Hola, continuamos con la diversion. Esta vez nos toca implementar la feature F20 segun el contrato docs/contrato_cliente_web.md"
  - "Si APi corriendo en http://localhost:8000 y autorizado para ejecutar GET http://localhost:8000/openapi.json"
- **S2 (OpenAPI F20 & Deadline/Policy Configuration)**:
  - Refresh `openapi.json` from `http://localhost:8000/openapi.json` and regenerate `src/shared/api/generated/` via `npm run api:generate`.
  - Shared timezone-preserving date/time utilities (`isoToLocalDateTimeInput`, `localDateTimeInputToIsoWithOffset`, `formatDisplayDateTime`, `formatRelativeMinutes`) in `src/shared/utils/dateTime.ts` so forms show dates in the user's display timezone and preserve explicit offset on save (`null` clears deadline).
  - Brand policy fields (`deadline_soft_enabled`, `deadline_soft_lead_minutes`, `artwork_alert_lead_minutes` integer `1..2147483647`) in `BrandsPanel.tsx`, clarifying disabling `deadline_soft_enabled` does not remove the final deadline or critical alert, and invalidating dependent queries (`readBrand`, `listAssets`, `readAsset`, `listAnnotations`, `readFlatplanAlerts`).
  - Issue `deadline` editing (local display TZ + explicit offset ISO 8601 + clear to `null`), table column, clone drawer deadline input, and full invalidations (`listIssues`, `readCurrentIssue`, `readIssue`, `listAssets`, `readAsset`, `listDeadlines`, `listAnnotations`, `readFlatplanAlerts`).
  - Section `relative_deadline_mins` input and table column in `SectionsPanel.tsx` + invalidations; workflow state (`StatesTransitionsPanel.tsx`) and `SectionDeadlinesPanel.tsx` invalidations & shared vs issue-scoped display.
- **S3 (Asset Deadlines & Production Alerts)**:
  - Render API-computed `deadline`, `deadline_soft`, and `deadline_manually_changed` read-only on asset list cards and asset detail (never send in asset create/edit payloads; never calculate deadlines or alerts in the browser).
  - Query `GET /annotations?annotation_type=deadline_alert&asset_id={id}` on asset detail (always visible above tabs) and `GET /annotations?annotation_type=deadline_alert&issue_page_id={id}` in `PageDetailDrawer` (no React polling timer; refreshed on SSE/mutations).
  - Render `warning` (`sol`) and `error` (`alerta`) read-only system alerts (`author_user_id: null`, `recipient_user_id: null`) with `"Sistema"` label, zero edit/resolve/reopen/delete actions, and excluded from private messages inbox; guard `AnnotationsPanel.tsx` against mutating or showing `#null` on `deadline_alert`.
- **S4 (Commercial Flatplan Alerts & F19 SSE Live Wiring)**:
  - Query `GET /issues/{issue_id}/flatplan/alerts` (`{ items: [{ kind, booking_id, page_id }] }`, non-paginated) with periodic refetch while flatplan or advertising views are open.
  - Use `${booking_id}:${kind}` as row key; display unplaced alerts (`page_id === null`) in bookings list & flatplan summary and placed alerts (`page_id !== null`) on flatplan page cards & `PageDetailDrawer`; note that empty list reflects current user's `read` scope.
  - Note that uploading artwork without approval does not remove `missing_artwork`; approving valid artwork does.
  - Invalidate `readFlatplanAlerts` on booking place/unplace/cancel/artwork/approval/status, flatplan mutations, page updates, issue deadline, section deadline, and brand policy changes.
  - Wire F19 SSE `deadline.alert_changed` -> `listAnnotations`, `booking.changed` -> `readFlatplanAlerts`, `page.changed` -> `readFlatplanAlerts` + `listAnnotations`, and `ready` resync.

## Tasks

- [x] **T1** (S1, S2 | route: `inline` | trigger: none — sequential work unit | commit: `2831506`) — Sync `openapi.json`, run `npm run api:generate`, update `BrandRead` test fixtures, implement `src/shared/utils/dateTime.ts`, extend `src/shared/i18n/index.ts`, update `BrandsPanel.tsx`, `IssuesPanel.tsx`, `SectionsPanel.tsx`, `StatesTransitionsPanel.tsx`, `SectionDeadlinesPanel.tsx`, and verify test-first with `dateTime.test.ts` and `f20-deadlines-config.test.tsx`. Verified GREEN (`dateTime.test.ts` 3/3, `f20-deadlines-config.test.tsx` 3/3, `editorial.test.tsx` 4/4, `workflow.test.tsx` 3/3; `npx tsc --noEmit` exit 0; `npm run lint` exit 0, 0 warnings; `Risk: item 3` — extended `BrandsPanel.tsx`, `IssuesPanel.tsx`, `SectionsPanel.tsx`, `StatesTransitionsPanel.tsx`, `SectionDeadlinesPanel.tsx`, `i18n/index.ts`, and regenerated OpenAPI SDK).
- [x] **T2** (S1, S3 | route: `inline` | trigger: none — sequential work unit) — Implement `ProductionDeadlineAlerts.tsx`, harden `AnnotationsPanel.tsx`, display read-only deadlines & production alerts in `AssetsPage.tsx` and `PageDetailDrawer.tsx`, update `AssetStateTransitionBar.tsx`, and verify test-first with `f20-production-alerts.test.tsx`. Verified GREEN (`f20-production-alerts.test.tsx` 3/3, `annotations.test.tsx` 3/3, `assets.test.tsx` 4/4, `f11-f12-lock-state.test.tsx` 5/5, `f16-renditions.test.tsx` 3/3, `flatplan.test.tsx` 3/3, `placements-fit.test.tsx` 3/3 — 24/24 passed; `npx tsc --noEmit` exit 0; `npm run lint` exit 0, 0 warnings; `Risk: item 3` — extended `AnnotationsPanel.tsx`, `AssetsPage.tsx`, `AssetStateTransitionBar.tsx`, and `PageDetailDrawer.tsx`).
- [ ] **T3** (S1, S4 | route: `inline` | trigger: none — sequential work unit) — Implement `CommercialAlertBadge.tsx` (`src/shared/ui/`), integrate commercial alerts in `FlatplanCanvas.tsx`, `PageDetailDrawer.tsx`, `AdvertisingPage.tsx`, `BookingArtworkModal.tsx`, wire F19 SSE in `liveEvents.ts`, verify test-first with `f20-commercial-alerts.test.tsx`, `f20-advertising-alerts.test.tsx`, and `f19-live-events.test.tsx`, run full checks + independent end-of-feature verifier, and close F20 logbook.

## Log

- **L1 (2026-11-18)**: "Hola, continuamos con la diversion. Esta vez nos toca implementar la feature F20 segun el contrato docs/contrato_cliente_web.md" — Created branch `feat/c5-wave5-f20` from `main` (`d256ce0`). Engram mirror marked pending because `mem_current_project` returned an unresolved project (`.engram/config.json` missing `project_name`).
- **L2 (2026-11-18)**: "Si APi corriendo en http://localhost:8000 y autorizado para ejecutar GET http://localhost:8000/openapi.json" — User authorized fetching `http://localhost:8000/openapi.json` to regenerate the TypeScript/TanStack Query OpenAPI SDK for F20.
