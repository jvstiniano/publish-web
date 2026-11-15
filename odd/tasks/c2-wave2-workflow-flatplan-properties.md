Objective: Implement MyPublish «Conecta» web client Stage C2 (Wave 2: F05 Workflow & Deadlines, F06 Interactive Flatplan & Layout Templates, F07 Custom Properties & Access Profiles) against `publish-api` (`http://localhost:8000`).
Branch: feat/c2-wave2 | Delivery strategy: ask-on-risk | Test runner: npx vitest run | Engram mirror: pending (`mem_current_project` returned empty project due to `.engram/config.json` validation)
Forecast authored changed lines: ~3,000 lines across T1–T3 (work-unit commits per feature slice).

## Specs

- **S1 (User Scope)**: "Hola, continuamos la implementación de la Etapa C2 (Ola 2: F05 Flujos de trabajo y cierres, F06 Planillo visual interactivo y plantillas, y F07 Propiedades personalizadas y perfiles de acceso)"
- **S2 (F05 — Workflow & Deadlines)**:
  - Workflow states by `asset_type` (`dossier`, `article`, `image`, `layout`, `ad`, `task`, `template`) and scope (brand base states + issue overrule states via `GET/POST /brands/{brand_id}/workflow-states` and `GET/POST /issues/{issue_id}/workflow-states`, `PATCH/DELETE /workflow-states/{state_id}`).
  - Visual workflow thread diagram ("El hilo") showing states ordered by `sort_order` with `forward` transitions as solid lines above and `backward` transitions as dashed lines below, plus state chips using `tint(color, scheme)` and `ensureVisible(color, scheme)`.
  - Transitions CRUD (`GET/POST /workflow-states/{state_id}/transitions`, `PATCH/DELETE /workflow-transitions/{transition_id}`).
  - Routing rules CRUD (`GET/POST /brands/{brand_id}/routing-rules?issue_id&section_id&state_id`, `PATCH/DELETE /routing-rules/{rule_id}`) with `<All>` representation for null filters and mutually exclusive user **or** group selector (`route_to_user_id` XOR `route_to_group_id`), handling `422` field errors and `409` conflicts.
  - Section state deadlines CRUD (`GET/POST /sections/{section_id}/state-deadlines`, `PATCH/DELETE /section-state-deadlines/{deadline_id}`) displaying relative minutes and `calculated_deadline` urgency indicators (`> 2h` muted, `2h–30m` `sol` warning, `< 30m` `alerta` light, overdue `alerta` filled «Vencido hace X min»).
- **S3 (F06 — Visual Flatplan & Layout Templates)**:
  - Layout templates catalog & CRUD (`GET/POST /brands/{brand_id}/layout-templates?is_active&template_type`, `PATCH/DELETE /layout-templates/{template_id}`).
  - Flagship `/flatplan` canvas (`GET /issues/{issue_id}/flatplan`): `--mp-surface-sunken` canvas, white paper page thumbnails (`--mp-paper` / `--mp-paper-ink`) in both themes, spreads paired with a 1px spine, `reading_order_reversed` support («Lectura invertida» badge + inverted spread order), 3 zoom levels (`resumen`, `normal`, `detalle`), «B/N» badge when `is_color = false`, 4px top section color band or `.mp-hatch` diagonal hatch when unassigned (`section_id = null`), and empty state with «Generar planillo» (`POST /issues/{issue_id}/flatplan/generate`).
  - Interactive drag & drop and accessible keyboard reordering (`Espacio` grab/drop, arrow keys move, `Esc` cancel) sending all `page_ids` via `POST /issues/{issue_id}/flatplan/reorder`, replacing `readFlatplanQueryKey` cache directly with the returned `FlatplanRead` without extra `GET`, and reverting order + showing `ProblemAlert` on `409`/`422`.
  - Spread insertion (`POST /issues/{issue_id}/flatplan/spreads`), spread deletion (`DELETE /issues/{issue_id}/flatplan/spreads?from_order&count`), range section/folio assignment (`POST /issues/{issue_id}/flatplan/assignments`), and side drawer for page properties/template/double-page spread (`PATCH /issues/{issue_id}/flatplan/pages/{page_id}`).
- **S4 (F07 — Custom Properties & Access Profiles)**:
  - Custom properties definitions CRUD (`GET/POST /custom-properties?brand_id&asset_type`, `PATCH/DELETE /custom-properties/{definition_id}`) supporting all 10 `data_type` values (`string`, `multistring`, `multiline`, `boolean`, `int`, `double`, `date`, `datetime`, `list`, `multilist`), wildcards (`brand_id = null`, `asset_type = "All"`), `ui_group_tab`, `value_list`, and an interactive `DynamicMetadataPreview` grouped by `ui_group_tab` and ordered by `sort_order`.
  - Access profiles CRUD (`GET/POST /access-profiles`, `PATCH/DELETE /access-profiles/{profile_id}`) with checkboxes for the closed 8-permission catalog (`listed`, `read`, `edit`, `edit_geometry`, `change_state_forward`, `change_state_backward`, `delete`, `download_original`).
  - Route & sidebar integration for `/flatplan`, `/admin/workflow`, `/admin/properties`, and `/admin/access-profiles`.

## Tasks

- [x] **T1** (S1, S2 | route: `inline` | trigger: none — sequential work unit) — Update `src/index.css` (`.mp-hatch`) and `src/shared/i18n/index.ts` (`es`/`en` Stage C2 strings), then implement F05 Workflow & Deadlines (`StatesTransitionsPanel`, `RoutingRulesPanel`, `SectionDeadlinesPanel`, `WorkflowAdminPage`) test-first with MSW (`src/features/workflow/__tests__/workflow.test.tsx`). Verified: 3/3 tests pass, `eslint` 0 errors/warnings, app `tsc` clean for F05 (`Risk: none` — new F05 components; `src/index.css` `.mp-hatch` and `src/shared/i18n/index.ts` additive keys).
- [ ] **T2** (S1, S3 | route: `inline` | trigger: none — sequential work unit) — Implement F06 Interactive Visual Flatplan & Layout Templates (`FlatplanCanvas`, `PageDetailDrawer`, `LayoutTemplatesPanel`, `FlatplanPage`) test-first with MSW (`src/features/flatplan/__tests__/flatplan.test.tsx`).
- [ ] **T3** (S1, S4 | route: `inline` | trigger: none — sequential work unit) — Implement F07 Custom Properties (`DynamicMetadataPreview`, `CustomPropertiesPanel`, `PropertiesAdminPage`) and Access Profiles (`AccessProfilesPanel`), wire `/flatplan`, `/admin/workflow`, `/admin/properties`, and `/admin/access-profiles` into `router.tsx` and `AppShellLayout.tsx`, test-first with MSW (`src/features/properties/__tests__/properties.test.tsx`), and run full `lint`, `test`, `build`.

## Log

- **L1 (2026-11-14)**: "Hola, continuamos la implementación de la Etapa C2 (Ola 2: F05 Flujos de trabajo y cierres, F06 Planillo visual interactivo y plantillas, y F07 Propiedades personalizadas y perfiles de acceso)" — Branched `feat/c2-wave2` from `main` (`8488d98`).
