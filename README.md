# publish-web

MyPublish editorial production web client built with React, TypeScript, Vite, and Mantine. It connects to `publish-api` via the generated OpenAPI SDK (`@hey-api/openapi-ts`) and covers editorial structure, flatplan planning, Redacción, Maquetación, advertising, assets, workflow, and production deadlines.

## Quick start

1. Install dependencies:
   ```bash
   npm ci
   ```
2. Configure the API endpoint in `.env` (see `.env.example`):
   ```env
   VITE_API_BASE_URL=http://localhost:8000
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Start Vite development server (`http://localhost:5173`) |
| `npm run build` | Type-check (`tsc -b`) and build production bundle into `dist/` |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Run Vitest unit and MSW component tests |
| `npm run test:e2e` | Run Playwright end-to-end tests against a live API |
| `npm run api:generate` | Regenerate typed client and TanStack Query hooks from `openapi.json` |

## Architecture & modules

Feature slices live under `src/features/` and remain isolated from each other, sharing infrastructure only via `src/shared/` and `src/app/context/`:

| Module | Path | Scope |
|--------|------|-------|
| `identity` | `src/features/identity/` | Authentication, token refresh, profile, users, and groups |
| `editorial` | `src/features/editorial/` | Brands (`GridConfig`), channels, issues, sections, and M2 typography catalog |
| `workflow` | `src/features/workflow/` | Asset workflow states, transitions, routing rules, and section deadlines |
| `properties` | `src/features/properties/` | F07 custom metadata definitions and permission profiles |
| `access` | `src/features/access/` | Brand admins, group authorizations, and effective permissions |
| `flatplan` | `src/features/flatplan/` | Visual flatplan, modular templates (`web_schema` v1), and F13 placements |
| `assets` | `src/features/assets/` | Articles (TipTap JSON + F14 track changes), dossiers, versions, and F16 renditions |
| `redaccion` | `src/features/redaccion/` | Lazy-loaded InCopy-role TipTap workspace with live M4 copyfit and Maqueta preview |
| `maquetacion` | `src/features/maquetacion/` | Lazy-loaded InDesign-role `web_canvas` editor, preflight, and M5 print outputs |
| `advertising` | `src/features/advertising/` | Ad bookings, page grid placement, F17 artwork/approval, and M5 print readiness |
| `annotations` | `src/features/annotations/` | Sticky notes, user messages, and F20 deadline alerts |
| `search` | `src/features/search/` | Full-text search and saved queries |
| `trash` & `audit` | `src/features/trash/`, `src/features/audit/` | Soft-deleted asset recovery/purge and traceability logs |

## End-to-end tests (Playwright)

Playwright specs in `e2e/` cover the four contract flows in `docs/contrato_cliente_web.md` (§7) against a running `publish-api` and seeded test database.

1. Install Chromium once:
   ```bash
   npx playwright install chromium
   ```
2. Provide credentials if different from defaults:
   ```bash
   E2E_BASE_URL=http://localhost:5173
   E2E_API_BASE_URL=http://localhost:8000
   E2E_ADMIN_USERNAME=admin
   E2E_ADMIN_PASSWORD=admin
   ```
3. Run the suite:
   ```bash
   npm run test:e2e
   ```

## Contract & design references

- [Web Client Contract](docs/contrato_cliente_web.md)
- [Redacción Module Contract](docs/contrato_modulo_redaccion.md)
- [Maquetación Module Contract](docs/contrato_modulo_maquetacion.md)
- [Visual Design System](docs/diseno_cliente_web.md)
