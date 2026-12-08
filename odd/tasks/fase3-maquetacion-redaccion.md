# ODD Feature: Fase 3 — Maquetación y Redacción web (API + Cliente)
Branch: `feat/fase-3-maquetacion-redaccion` (stacked on `feat/fase-2-maquetacion-redaccion`) | Delivery strategy: `ask-on-risk` | Forecast: ~750 authored changed lines (excluding generated OpenAPI client)
Test runner: `npm test` (Vitest) | Typecheck & build: `npm run build` | Lint: `npm run lint`

## Specs

- **S1 (3.1 Folio editorial por marca — API-1):** Editor visual de `folio_config` por marca en `BrandsPanel.tsx` (`BrandFolioEditor.tsx`) y vista previa aproximada de 3 slots (`left`, `center`, `right`) + `section_color_band` + `rule_below` + espejo en páginas pares (`even: "mirror"` o explícito) en `documentState.ts` y `MaquetacionCanvas.tsx` (siempre con la API como fuente de verdad).
- **S2 (3.2 Estilo gráfico de filetes y recuadros — API-2):** Controles de trazo (`stroke_weight_pt`, `stroke_color_id`) para `rule` y `box`, y de relleno (`fill_color_id`, `fill_tint_pct`) para `box` en `MaquetacionInspectorPanel.tsx` y estilos renderizados en `MaquetacionCanvas.tsx` usando los colores CMYK de la marca.
- **S3 (3.3 Cola de salida con timeout y diagnóstico — API-3):** Mostrar `failure_code` / `failure_detail` (incluyendo `worker_timeout`) y habilitar `Reintentar` directamente en las salidas fallidas dentro de `MaquetacionOutputPanel.tsx`.
- **S4 (3.5 Opcionales API-5 y API-7):** Consumir `created_by_display_name` en `HistorialPanel.tsx` (evitando consultar `/users` cuando todas las versiones ya traen el nombre) y renderizar `placements_count` + `latest_print_output_status` en las tarjetas de `FlatplanCanvas.tsx`.
- **Diferido por el usuario:** 3.4 (viñetas / API-4) queda excluido de esta fase ("Lo que quedó pendiente son las viñetas, eso lo revisamos despues").

## Tasks

- [x] **T0** (Setup OpenAPI) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `4d8a594` — Sincronizar `openapi.json` desde `http://localhost:8000/openapi.json`, regenerar `src/shared/api/generated/`, verificar `tsc -b --noEmit` y tests base en verde.
- [x] **T1** (S1) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `f55d922` — Editor de `folio_config` por marca (`BrandFolioEditor.tsx` + `BrandsPanel.tsx`), utilidad compartida `src/shared/utils/cmyk.ts`, `src/shared/utils/folio.ts` y vista previa de folio de 3 slots en `MaquetacionCanvas.tsx`.
- [x] **T2** (S2) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `cefe2d9` — Controles de grosor, color de trazo y relleno/tinte en `MaquetacionInspectorPanel.tsx` y renderizado visual en `MaquetacionCanvas.tsx` para marcos `rule` y `box`.
- [x] **T3** (S3, S4) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `e31a907` — Diagnóstico `worker_timeout` y reintento en `MaquetacionOutputPanel.tsx`, `created_by_display_name` en `HistorialPanel.tsx` y `placements_count` / `latest_print_output_status` en `FlatplanCanvas.tsx`.

## Log

- **L1 (2026-12-06):** «Continuamos con la Fase 3, ya se ha implementado las mejoras en la API. U» / «Lo que quedó pendiente son las viñetas, eso lo revisamos despues»
- **L2 (2026-12-06):** Verificado en `http://localhost:8000/openapi.json` que están disponibles `FolioConfig` (`BrandRead`/`BrandUpdate`), `VersionRead`/`VersionSummary.created_by_display_name` y `PageRead.placements_count`/`latest_print_output_status`. Rama `feat/fase-3-maquetacion-redaccion` creada desde `feat/fase-2-maquetacion-redaccion`. Se procede con T0.
- **L3 (2026-12-06):** T0 (`4d8a594`), T1 (`f55d922`), T2 (`cefe2d9`) y T3 (`e31a907`) completados en verde (3.4 viñetas/API-4 diferido explícitamente por el usuario). Verificación final completa: `npm run lint` (0 errores, 5 warnings preexistentes), `npm run build` (`tsc -b && vite build` exitoso, 0 errores) y `npx vitest run --maxWorkers=2` (**50/50 archivos, 207/207 pruebas en verde**; una corrida previa saturada tuvo un flake de timing en `fase2-maquetacion.test.tsx` 2.3a/2.3b que pasó 8/8 en ejecución aislada y 50/50 en la corrida completa final).
