# Contrato del Cliente Web — MyPublish (Olas 0 a 3)

**Fuentes:** `docs/plan_implementacion_api.md`, `docs/prd_mypublish.md` y el OpenAPI que genera el API (`GET /openapi.json`, 126 operaciones, 94 esquemas).
**Alcance:** las features cerradas del API: F00 a F10 (Olas 0, 1, 2 y 3).
**Stack decidido (2026-11-13):** React + TypeScript.

Este documento es el acuerdo entre el API y el cliente web. **El OpenAPI es la fuente de verdad de rutas y DTOs**; este documento cubre lo que el OpenAPI no dice: autenticación, errores, permisos, reglas de dominio que la UI debe respetar, brechas del API y el plan de pantallas por ola. El lenguaje visual, los temas claro y oscuro y los patrones de pantalla están en `docs/diseno_cliente_web.md`.

---

## 1. Stack del cliente

| Necesidad | Elección | Motivo |
|-----------|----------|--------|
| Lenguaje | TypeScript `strict` | Los DTOs se generan desde el OpenAPI |
| Build y dev server | Vite | Rápido, sin configuración |
| Datos del servidor | TanStack Query | Caché, invalidación, reintentos y estados de carga |
| Rutas | TanStack Router | Rutas y parámetros de búsqueda tipados |
| Cliente HTTP generado | `@hey-api/openapi-ts` (cliente `fetch` + plugin de TanStack Query) | Tipos y hooks generados; un cambio en el API rompe el build del cliente |
| Formularios | React Hook Form + Zod | Validación tipada; los límites replican los del OpenAPI |
| Tablas | TanStack Table | Paginación por `limit`/`offset` del servidor |
| Drag & drop | dnd-kit | Reordenar el planillo y ubicar avisos en la grilla |
| Componentes de UI | Mantine | Formularios, tablas, modales y fechas para back-office (ver D-C2) |
| Tests unitarios y de componentes | Vitest + Testing Library | — |
| API simulada | MSW | Tests sin backend; handlers tipados con los DTOs generados |
| Tests end-to-end | Playwright | Contra el API real con base de datos de pruebas |
| Calidad | ESLint + Prettier + `tsc --noEmit` | Paridad con `ruff` y `mypy --strict` del API |

---

## 2. Arquitectura del cliente

Screaming Architecture, igual que el API: las carpetas reflejan los módulos del dominio, no las capas técnicas.

```text
web/src/
├── app/                 # Arranque: providers, router raíz, layout, guards
├── shared/
│   ├── api/
│   │   ├── generated/   # Salida de openapi-ts. No se edita a mano
│   │   ├── client.ts    # baseUrl, inyección del token, refresh single-flight
│   │   └── problem.ts   # Parseo de application/problem+json
│   ├── auth/            # Sesión, tokens, claims, hooks useSession/useIsAdmin
│   ├── permissions/     # Hook usePermissions(contexto) sobre effective-permissions
│   └── ui/              # Componentes de presentación sin dominio
└── features/
    ├── identity/        # F01 login, perfil, usuarios, grupos
    ├── editorial/       # F02 marcas, canales, ejemplares, secciones
    ├── audit/           # F04
    ├── workflow/        # F05 estados, transiciones, ruteo, deadlines
    ├── flatplan/        # F06 planillo y plantillas
    ├── properties/      # F07
    ├── access/          # F09 perfiles, autorizaciones, admins de marca
    ├── assets/          # F08 activos, versiones, dossiers
    └── advertising/     # F10 reservas y área útil
```

**Reglas:**

- Cada feature expone pantallas (contenedores) y componentes de presentación. Los contenedores usan los hooks generados; los componentes de presentación solo reciben props.
- Una feature no importa archivos internos de otra; comparte por `shared/`.
- Nadie edita `shared/api/generated/`. Se regenera con `npm run api:generate` contra el OpenAPI del API.
- Ningún tipo de DTO se escribe a mano.

---

## 3. Contrato transversal

### 3.1 Conexión

| Tema | Contrato |
|------|----------|
| URL base | Variable `VITE_API_BASE_URL` (por ejemplo `http://localhost:8000`) |
| Formato | `application/json` en entrada y salida; errores en `application/problem+json` |
| Esquema | `GET /openapi.json`; documentación interactiva en `GET /docs` |
| Salud | `GET /health` (público) |
| CORS | El API permite los orígenes de `CORS_ORIGINS` (por defecto `http://localhost:5173`, brecha B1 resuelta). El proxy de Vite sigue siendo una opción |

### 3.2 Autenticación (F01)

Tokens Bearer. El access token es un JWT corto; el refresh token es opaco, se persiste en el servidor y **rota** en cada uso.

| Operación | Request | Respuesta |
|-----------|---------|-----------|
| `POST /auth/login` | `{ username, password }` | `200 TokenPair` · `401` credenciales inválidas o cuenta no disponible |
| `POST /auth/refresh` | `{ refresh_token }` | `200 TokenPair` nuevo · `401` token desconocido, revocado o vencido |
| `POST /auth/logout` | `{ refresh_token }` | `204` siempre (un token desconocido o ya revocado no es error) |

`TokenPair = { access_token, refresh_token, token_type: "bearer", expires_in }` (`expires_in` en segundos; 15 minutos por defecto; el refresh dura 14 días).

**Claims del access token** (lectura solo para la UI, nunca como seguridad):

| Claim | Contenido |
|-------|-----------|
| `sub` | id del usuario (string) |
| `username` | nombre de usuario |
| `adm` | `true` si pertenece a un grupo administrador del sistema |
| `grp` | ids de sus grupos |
| `exp` / `iat` | vencimiento y emisión |

**Reglas para el cliente:**

1. Enviar `Authorization: Bearer <access_token>` en toda operación salvo `/health` y `/auth/*`.
2. Ante un `401` en una operación autenticada: hacer **un** refresh y reintentar la operación una sola vez. Si el refresh falla, cerrar la sesión y llevar al login.
3. **Refresh single-flight.** El refresh revoca el token presentado, así que dos refresh en paralelo con el mismo token hacen fallar al segundo. Todas las peticiones que reciban 401 esperan la misma promesa de refresh. Con varias pestañas, coordinar con `BroadcastChannel` o un lock (`navigator.locks`).
4. Refresh proactivo unos 60 segundos antes de `exp`.
5. `adm` y `grp` se congelan al emitir el token: un cambio de grupos se ve en la UI recién en el siguiente refresh (hasta 15 minutos).
6. Almacenamiento: access token solo en memoria; refresh token según la decisión D-C3.

### 3.3 Errores (RFC 9457)

Todo error responde `application/problem+json`:

```json
{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "instance": "/ad-bookings/12/placement",
  "detail": "The area overlaps ad booking 7 on page 3."
}
```

Los errores de validación (`422`) agregan `errors`:

```json
{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "instance": "/assets",
  "detail": "The request is not valid.",
  "errors": [{ "loc": ["body", "name"], "msg": "String should have at least 1 character", "type": "string_too_short" }]
}
```

| Estado | Significado | Comportamiento de la UI |
|--------|-------------|-------------------------|
| 401 | Sin token, token inválido o vencido (`WWW-Authenticate: Bearer`) | Refresh y reintento (§3.2); si falla, login |
| 403 | Autenticado pero sin permiso | Mensaje "sin permiso"; no reintentar |
| 404 | No existe, o el activo está en la papelera | Pantalla de no encontrado; invalidar la caché de ese recurso |
| 409 | Conflicto: duplicado, en uso por otro registro, solapamiento, transición inválida | Mostrar `detail`; refrescar los datos afectados |
| 422 | Validación | Mapear `errors[].loc` a los campos del formulario (ver abajo); el resto como error general |
| 500 | Error inesperado | Mensaje genérico; el `detail` no trae información interna |

**Mapeo de `loc` a campos:** se descarta el primer elemento cuando es `body` o `query`; el resto es la ruta del campo (por ejemplo `["body", "grid_config", "columns"]` → `grid_config.columns`). Las validaciones de dominio usan la misma forma: `content_blocks` llega como `["content_blocks", "headline"]`.

Los mensajes `detail` están en inglés y son para el desarrollador. La UI muestra textos propios por código de estado y contexto, y usa `detail` solo como información secundaria.

> Cada operación declara en el OpenAPI los errores que puede responder (`401/403/404/409/422`), todos con el esquema `Problem` (brecha B2 resuelta). El cliente los trata de forma uniforme con `problem.ts`.

### 3.4 Paginación

Los listados paginados reciben `limit` (1 a 100; 50 por defecto) y `offset` (≥ 0), y devuelven:

```json
{ "items": [], "total": 0, "limit": 50, "offset": 0 }
```

Los listados no paginados devuelven un arreglo plano. Cuál es cuál está en la tabla del §5 (columna **Pág.**).

### 3.5 Tipos y convenciones

| Tema | Contrato |
|------|----------|
| IDs | Enteros `BIGINT`. En TypeScript caben en `number` mientras no superen 2^53 − 1; aceptado para el MVP |
| UUID públicos | `public_uid` (activos) y `public_approval_uid` (reservas); son los únicos ids para URLs externas |
| Fechas con hora | ISO 8601 con zona (`date-time`). Mostrar en la zona del navegador |
| Fechas sin hora | `YYYY-MM-DD` (`publication_date`). No convertir de zona |
| Colores | `#RRGGBB` |
| `PATCH` | Parcial: solo se envían los campos que cambian. En activos, `content_blocks` y `metadata` **reemplazan el objeto completo** |
| Deadlines relativos | Minutos; negativo significa "antes de" |
| Orden de claves JSONB | No se garantiza (por ejemplo en `permissions`); la UI no depende del orden |

---

## 4. Roles y permisos en la UI

La UI oculta o deshabilita acciones para mejorar la experiencia. **La seguridad la aplica el API**: un `403` siempre manda.

| Rol | Cómo lo sabe el cliente | Qué habilita |
|-----|-------------------------|--------------|
| Usuario autenticado | Tiene sesión | Lecturas de configuración, `GET/PATCH /users/me`, listados de activos filtrados |
| Administrador del sistema | Claim `adm` del token (brecha B3) | Toda la configuración: usuarios, grupos, marcas, canales, ejemplares, secciones, workflow, planillo, propiedades, perfiles, autorizaciones, reservas, auditoría |
| Administrador de marca | `effective-permissions` le devuelve el catálogo completo; si hace falta mostrarlo, cruzar `GET /brands/{brand_id}/admins` con el claim `grp` | Saltea la matriz de permisos en los activos de su marca; la configuración sigue siendo solo del administrador del sistema |
| Matriz de permisos (F09) | `GET /brands/{brand_id}/effective-permissions?issue_id&section_id&state_id` | Acciones sobre activos |

**Catálogo cerrado de permisos:** `listed`, `read`, `edit`, `edit_geometry`, `change_state_forward`, `change_state_backward`, `delete`, `download_original`.

**Qué permiso exige cada operación de activos:**

| Operación | Permiso |
|-----------|---------|
| `GET /assets` y `GET /assets/{id}/members` | Filtran por `listed` (el `total` cuenta solo lo visible) |
| `GET /assets/{id}`, versiones, diff, miembros, ejemplares adicionales | `read` |
| `POST /assets` | `edit` en el contexto destino (marca, ejemplar, sección, estado) |
| `PATCH /assets/{id}` | `edit`; si cambia `section_id`, también `edit` en la sección nueva |
| Restaurar versión, agregar o quitar miembros, crear tareas, asignar ejemplares | `edit` |
| `DELETE /assets/{id}` | `delete` (va a la papelera; después responde 404) |

**Hook recomendado:** `usePermissions({ brandId, issueId, sectionId, stateId })` sobre `effective-permissions`, con `staleTime` de unos minutos, devuelve `has(permission)`. Para un activo se usa su propio contexto (`brand_id`, `issue_id`, `section_id`, `state_id`). Los administradores del sistema y los de la marca reciben el catálogo completo.

`user_id` en `effective-permissions` solo lo pueden usar administradores (otro usuario → `403`).

---

## 5. Catálogo de operaciones por ola

Notación: **Auth** `U` = usuario autenticado, `A` = administrador del sistema, `P(x)` = permiso `x` de la matriz, `—` = público. **Pág.** `✓` = paginado.

### Ola 0 — F00 Fundaciones

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /health` | — | | Indicador de conexión |

### Ola 1 — F01 Identidad

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `POST /auth/login` · `/auth/refresh` · `/auth/logout` | — | | Sesión (§3.2) |
| `GET /users/me` | U | | Perfil y cabecera |
| `PATCH /users/me` (`PreferencesUpdate`) | U | | Preferencias: `track_changes_color`, `language`, `notify_direct_route`, `notify_group_route` |
| `GET/POST /users` · `GET/PATCH/DELETE /users/{user_id}` | A | ✓ | ABM de usuarios |
| `GET /users/{user_id}/groups` · `PUT/DELETE /users/{user_id}/groups/{group_id}` | A | | Grupos de un usuario |
| `GET/POST /groups` · `GET/PATCH/DELETE /groups/{group_id}` | A | ✓ | ABM de grupos |
| `GET /groups/{group_id}/users` | A | | Miembros de un grupo |

Reglas: la contraseña nueva tiene de 8 a 128 caracteres; un usuario inactivo o fuera de `valid_from`/`valid_until` recibe `401` al iniciar sesión; borrar un usuario referenciado por un activo da `409`.

### Ola 1 — F02 Estructura editorial

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /brands` | U | ✓ | Selector de marca |
| `POST /brands` · `PATCH/DELETE /brands/{brand_id}` | A | | ABM de marcas; incluye `grid_config` |
| `GET /brands/{brand_id}` | U | | Detalle |
| `POST /brands/{brand_id}/clone` (`{ name, code }`) | A | | Clonar la configuración de una marca |
| `GET /brands/{brand_id}/channels` | U | | Canales de la marca |
| `POST /brands/{brand_id}/channels` · `PATCH/DELETE /channels/{channel_id}` | A | | ABM de canales (`print`, `web`, `newsletter`, `social`) |
| `GET /channels/{channel_id}` | U | | Detalle |
| `GET /channels/{channel_id}/issues` | U | ✓ | Ejemplares del canal |
| `GET /channels/{channel_id}/issues/current` | U | | Anterior, actual y siguiente (`CurrentIssueWindow`) |
| `POST /channels/{channel_id}/issues` · `PATCH/DELETE /issues/{issue_id}` | A | | ABM de ejemplares |
| `GET /issues/{issue_id}` | U | | Detalle |
| `POST /issues/{issue_id}/current` | A | | Marcar como actual (desmarca el anterior del canal) |
| `POST /issues/{issue_id}/clone` | A | | Clonar un ejemplar previo |
| `GET /brands/{brand_id}/sections` · `GET /issues/{issue_id}/sections` | U | | Secciones de marca y *overrule* del ejemplar |
| `POST` de las mismas rutas · `PATCH/DELETE /sections/{section_id}` | A | | ABM de secciones |
| `GET /sections/{section_id}` | U | | Detalle |

Reglas: el código de sección es único por marca y ejemplar; `grid_config = { columns, modules_per_col, page_width_mm, page_height_mm }` define la grilla que usan el planillo y las reservas.

### Ola 1 — F04 Auditoría

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /audit-logs?asset_id&user_id&from&to` | A | ✓ | Consulta de trazabilidad |

F03 (storage y jobs) no expone operaciones HTTP en esta etapa.

### Ola 2 — F05 Configuración de workflow

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /brands/{brand_id}/workflow-states?asset_type` · `GET /issues/{issue_id}/workflow-states?asset_type` | U | | Estados por tipo de activo (marca y *overrule* del ejemplar) |
| `POST` de las mismas rutas · `PATCH/DELETE /workflow-states/{state_id}` | A | | ABM de estados |
| `GET /workflow-states/{state_id}` | U | | Detalle |
| `GET /workflow-states/{state_id}/transitions` | U | | Transiciones `forward`/`backward` |
| `POST /workflow-states/{state_id}/transitions` · `PATCH/DELETE /workflow-transitions/{transition_id}` | A | | Editar transiciones |
| `GET /workflow-transitions/{transition_id}` | U | | Detalle |
| `GET /brands/{brand_id}/routing-rules?issue_id&section_id&state_id` | U | ✓ | Reglas de ruteo |
| `POST /brands/{brand_id}/routing-rules` · `PATCH/DELETE /routing-rules/{rule_id}` | A | | ABM de reglas |
| `GET /routing-rules/{rule_id}` | U | | Detalle |
| `GET /sections/{section_id}/state-deadlines` | U | | Deadlines por sección y estado |
| `POST /sections/{section_id}/state-deadlines` · `PATCH/DELETE /section-state-deadlines/{deadline_id}` | A | | ABM de deadlines |
| `GET /section-state-deadlines/{deadline_id}` | U | | Detalle |

Reglas: una regla de ruteo va a un usuario **o** a un grupo, nunca a ambos (el formulario usa un selector excluyente); una marca nueva ya trae estados por defecto para cada tipo de activo; borrar un estado que usa un activo da `409`.

### Ola 2 — F06 Planillo

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /brands/{brand_id}/layout-templates?is_active&template_type` | U | ✓ | Catálogo de plantillas |
| `POST /brands/{brand_id}/layout-templates` · `PATCH/DELETE /layout-templates/{template_id}` | A | | ABM de plantillas |
| `GET /layout-templates/{template_id}` | U | | Detalle |
| `GET /issues/{issue_id}/flatplan` | U | | Vista del planillo (`FlatplanRead`) |
| `POST /issues/{issue_id}/flatplan/generate` | A | | Generar las páginas desde `expected_pages` |
| `POST /issues/{issue_id}/flatplan/reorder` (`{ page_ids }`) | A | | Reordenar con drag & drop |
| `POST /issues/{issue_id}/flatplan/spreads` (`{ after_order, count }`) | A | | Insertar pliegos |
| `DELETE /issues/{issue_id}/flatplan/spreads?from_order&count` | A | | Eliminar pliegos |
| `POST /issues/{issue_id}/flatplan/assignments` (`{ from_order, to_order, section_id, folio_start? }`) | A | | Asignar sección y folio por rango |
| `GET /issues/{issue_id}/flatplan/pages/{page_id}` | U | | Detalle de página |
| `PATCH /issues/{issue_id}/flatplan/pages/{page_id}` | A | | Plantilla, doble página y propiedades |

Reglas para la UI:

- **Reorder envía todos los `page_id` del ejemplar**, cada uno una vez, en el orden nuevo. Los folios se renumeran. `generate`, `reorder`, `spreads` y `assignments` devuelven el `FlatplanRead` completo: reemplazar la caché con esa respuesta, sin otro `GET`. El `PATCH` de una página devuelve solo esa `PageRead`.
- `generate` exige `expected_pages` par y mayor que 0 (`422`) y un ejemplar sin páginas (`409`).
- Los pliegos agregan o quitan `2 × count` páginas. Quitar pliegos con un aviso activo ubicado da `409`.
- Una doble página necesita una página siguiente libre.
- El orden de lectura puede estar invertido (`reading_order_reversed` en marca o ejemplar): la vista lo respeta.

### Ola 2 — F07 Propiedades personalizadas

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /custom-properties?brand_id&asset_type` | U | ✓ | Definiciones; arman el formulario dinámico de `metadata` |
| `POST /custom-properties` · `PATCH/DELETE /custom-properties/{definition_id}` | A | | ABM de definiciones |
| `GET /custom-properties/{definition_id}` | U | | Detalle |

Tipos de dato y control sugerido: `string` → texto · `multistring` → lista de textos · `multiline` → área de texto · `boolean` → casilla · `int`/`double` → número · `date`/`datetime` → selector de fecha · `list` → select de `value_list` · `multilist` → multiselect de `value_list`. Respetar `is_mandatory`, `is_editable`, `default_value`, `ui_group_tab` (pestaña) y `sort_order`. `brand_id` nulo y `asset_type = "All"` son comodines. El API rechaza con `422` un `metadata` que no cumple.

### Ola 3 — F08 Núcleo de activos

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /assets?brand_id&issue_id&section_id&state_id&asset_type` | U, filtra `listed` | ✓ | Listado (`AssetSummary`, sin contenido) |
| `POST /assets` | P(edit) | | Crear activo (versión 0.1) |
| `GET /assets/{asset_id}` | P(read) | | Detalle con `content_blocks` y métricas |
| `PATCH /assets/{asset_id}` | P(edit) | | Guardar (nueva versión menor si algo cambia) |
| `DELETE /assets/{asset_id}` | P(delete) | | Enviar a la papelera |
| `GET /assets/{asset_id}/versions` | P(read) | ✓ | Historial, más reciente primero |
| `GET /assets/{asset_id}/versions/{version_id}` | P(read) | | Versión con contenido |
| `GET /assets/{asset_id}/versions/diff?from_version_id&to_version_id` | P(read) | | Diff unificado de `plain_content` |
| `POST /assets/{asset_id}/versions/{version_id}/restore` | P(edit) | | Restaurar (crea una versión nueva) |
| `GET /assets/{asset_id}/members?asset_type` | P(read), filtra `listed` | | Miembros del dossier (`asset_type=task` lista sus tareas) |
| `POST /assets/{asset_id}/members` (`{ asset_id }`) · `DELETE /assets/{asset_id}/members/{member_id}` | P(edit) | | Agregar o quitar miembros |
| `POST /assets/{asset_id}/tasks` | P(edit) | | Crear tarea en el dossier, ruteada a un usuario **o** un grupo |
| `GET /assets/{asset_id}/issues` · `POST` (`{ issue_id }`) · `DELETE /assets/{asset_id}/issues/{issue_id}` | P(read) / P(edit) | | Ejemplares adicionales |

**`content_blocks` por tipo de activo** (claves desconocidas → `422`; las ausentes quedan ausentes):

| `asset_type` | Bloques |
|--------------|---------|
| `article` | `kicker` (volanta), `headline` (titular), `standfirst` (bajada), `body: string[]` (un elemento por párrafo), `highlights: string[]` (destacados), `byline` (firma), `captions: string[]` (epígrafes) |
| `image` | `caption`, `credit` |
| `task` | `description` |
| `dossier` | `summary` |
| `layout`, `ad`, `template` | Ninguno (`{}`) |

Reglas para la UI:

- Las métricas (`word_count`, `char_count`, `line_count`, `paragraph_count`) y `plain_content` las calcula el servidor. El editor puede mostrar un conteo local mientras se escribe, pero el valor oficial es el de la respuesta.
- Sin `state_id`, el activo nace en el estado de menor `sort_order` de su tipo.
- La versión se muestra como `major_version.minor_version`. Un `PATCH` que no cambia nada no crea versión.
- `issue_id` es el ejemplar principal; los adicionales viven en `/assets/{id}/issues`.
- Un miembro de dossier es un activo de la misma marca que no es dossier; agregarlo dos veces da `409`.
- Tras `DELETE`, el activo responde `404`: quitarlo de las cachés de listado.
- Los tipos `ad`, `layout`, `image` con binario y el check-out llegan en la Ola 4 (F11, F16, F17).

### Ola 3 — F09 Matriz de permisos

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /access-profiles` | U | ✓ | Perfiles |
| `POST /access-profiles` · `PATCH/DELETE /access-profiles/{profile_id}` | A | | ABM de perfiles con casillas del catálogo de permisos |
| `GET /access-profiles/{profile_id}` | U | | Detalle |
| `GET /brands/{brand_id}/authorizations?group_id&issue_id&section_id&state_id` | U | ✓ | Matriz grupo × contexto × perfil |
| `POST /brands/{brand_id}/authorizations` · `PATCH/DELETE /brands/{brand_id}/authorizations/{authorization_id}` | A | | ABM de autorizaciones |
| `GET /brands/{brand_id}/authorizations/{authorization_id}` | U | | Detalle |
| `GET /brands/{brand_id}/admins` | U | | Grupos administradores de la marca |
| `PUT/DELETE /brands/{brand_id}/admins/{group_id}` | A | | Asignar o quitar |
| `GET /brands/{brand_id}/effective-permissions?user_id&issue_id&section_id&state_id` | U (`user_id` solo A) | | Permisos efectivos (§4) |

Regla: en una autorización, `issue_id`, `section_id` o `state_id` nulos significan **`<All>`**; la UI los muestra así.

### Ola 3 — F10 Reservas publicitarias (modo nativo)

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /issues/{issue_id}/ad-bookings?status&assigned_page_id` | U | ✓ | Reservas del ejemplar |
| `POST /issues/{issue_id}/ad-bookings` | A | | Crear reserva |
| `GET /ad-bookings/{booking_id}` | U | | Detalle |
| `PATCH /ad-bookings/{booking_id}` | A | | Datos comerciales y tamaño |
| `POST /ad-bookings/{booking_id}/cancel` | A | | Cancelar (libera el área) |
| `PUT /ad-bookings/{booking_id}/placement` (`{ page_id, grid_col_start, grid_row_start }`) | A | | Ubicar en página (drag & drop sobre la grilla) |
| `DELETE /ad-bookings/{booking_id}/placement` | A | | Desubicar (`placed` → `reserved`) |
| `POST /ad-bookings/{booking_id}/status` (`{ status }`) | A | | Avanzar el ciclo |
| `GET /issue-pages/{page_id}/ad-space` | U | | Área total, ocupada y restante de la página, con sus reservas |

**Ciclo de estados:**

```text
reserved ──ubicar──▶ placed ──▶ art_received ──▶ in_review ──▶ approved
   ▲                    │
   └────desubicar───────┘
cualquiera salvo cancelled ──cancel──▶ cancelled (terminal)
```

Reglas para la UI:

- `POST /status` avanza un paso por vez y sin retroceso (`409` fuera de orden). La UI ofrece solo el siguiente estado válido.
- Ubicar una reserva `reserved` la pasa a `placed`; si ya tenía arte, conserva su estado.
- Solo una reserva `placed` se puede desubicar.
- Ubicar valida que el área entre en la grilla de la marca (`422`) y que no se solape con otra reserva activa de la página (`409`). La vista de grilla puede marcar los solapamientos antes de enviar, pero la decisión es del servidor.
- Una reserva `cancelled` no admite cambios (`409`).
- Después de ubicar, desubicar o cancelar: invalidar `ad-space` de las páginas afectadas y el listado de reservas.

---

## 6. Brechas del API para el cliente

Se detectaron al preparar este contrato. Ninguna impide empezar C0, y todas tienen un rodeo temporal; conviene cerrarlas antes de la etapa indicada.

| # | Brecha | Impacto en el cliente | Propuesta | Antes de | Estado |
|---|--------|-----------------------|-----------|----------|--------|
| B1 | El API no configura CORS | El navegador bloquea el API desde otro origen | `CORSMiddleware` con orígenes desde `Settings` (`CORS_ORIGINS`); en desarrollo, proxy de Vite | Despliegue fuera de `localhost` | **Resuelta**: `CORS_ORIGINS` (lista JSON, por defecto `["http://localhost:5173"]`), sin credenciales |
| B2 | El OpenAPI solo declara `422`; faltan `401/403/404/409` | Los tipos generados no describen los errores | Declarar `responses` con un esquema `Problem` común en los routers | C1 | **Resuelta**: cada operación declara sus `401/403/404/409/422` con el esquema `Problem` (`application/problem+json`); el `HTTPValidationError` de FastAPI ya no se publica |
| B3 | `UserRead` (`GET /users/me`) no incluye `is_system_admin` | El cliente lee el claim `adm` del JWT para mostrar la administración | Agregar `is_system_admin` (y opcionalmente los ids de grupos) a la respuesta de `/users/me` | C1 | Pendiente |
| B4 | `operationId` autogenerados por FastAPI (por ejemplo `login_auth_login_post`) | Nombres de funciones y hooks generados poco legibles | `generate_unique_id_function` que use `tag_nombre` (por ejemplo `auth_login`) | C0 | **Resuelta**: el `operationId` es el nombre de la función del endpoint (`login`, `list_users`), único en todo el API |
| B5 | `GET /users` y `GET /groups` son solo para administradores | Un editor no puede elegir a quién rutear una tarea (`POST /assets/{id}/tasks`) | Endpoint de lectura acotado (por ejemplo `GET /routing-targets?brand_id`) con usuarios activos y grupos con `is_routable` | C3 | Pendiente |

---

## 7. Plan de implementación del cliente

Cada etapa del cliente se apoya en una ola cerrada del API. Las etapas se implementan con ODD, con tests y docs en el mismo commit que el comportamiento.

| Etapa | Ola del API | Entregable | Terminado cuando |
|-------|-------------|------------|------------------|
| **C0 Fundaciones** | Ola 0 | Proyecto Vite + TS strict, estructura del §2, generación del cliente (`api:generate`), `client.ts` con Bearer, `problem.ts`, TanStack Query/Router, Mantine con el tema claro/oscuro de `docs/diseno_cliente_web.md` §13, MSW, Vitest, Playwright, ESLint/Prettier, CI con `tsc`, lint y tests | `npm run build` y la suite pasan; `/health` se muestra en la UI |
| **C1 Identidad y estructura** | Ola 1 | Login, logout, refresh single-flight y multi-pestaña; guards por sesión y `adm`; perfil y preferencias; ABM de usuarios y grupos; marcas, canales, ejemplares (con actual y clonar) y secciones; consulta de auditoría | Un token vencido se renueva sin que el usuario lo note; dos refresh simultáneos no cierran la sesión; un no administrador no ve la administración y un `403` se muestra bien |
| **C2 Workflow y planillo** | Ola 2 | Estados y transiciones por tipo de activo, reglas de ruteo, deadlines por sección; plantillas; **planillo visual** con generar, reordenar por drag & drop, insertar y quitar pliegos, asignar sección y folios, dobles páginas; definiciones de propiedades personalizadas | Reordenar envía todos los ids y la vista usa la respuesta; `409`/`422` del planillo se muestran sin perder el estado |
| **C3 Activos, permisos y avisos** | Ola 3 | Listado y detalle de activos; editor estructurado de artículo por bloques; formulario de `metadata` desde las propiedades; historial, diff y restaurar; dossiers con miembros y tareas; perfiles, autorizaciones y admins de marca; permisos efectivos en la UI; reservas con ubicación en la grilla de la página y área útil | Las acciones de un activo respetan los permisos efectivos; un solapamiento de reserva muestra el `409`; restaurar crea una versión nueva visible en el historial |

**Estrategia de tests:**

- Unitarios: `problem.ts`, mapeo de `loc` a campos, refresh single-flight, cálculo de la grilla de avisos.
- Componentes con MSW: cada formulario con su caso feliz, `422` por campo y `409`.
- End-to-end con Playwright contra el API real y una base de pruebas: login y refresh, crear un ejemplar y generar su planillo, crear un artículo y restaurar una versión, ubicar una reserva y ver el área útil.

---

## 8. Decisiones abiertas del cliente

| # | Decisión | Recomendación |
|---|----------|---------------|
| D-C1 | Dónde vive el cliente | Repositorio propio (`publish-web`) con su propio ciclo de versiones; consume el OpenAPI publicado por el API. Alternativa: carpeta `web/` en este repositorio (monorepo) para versionar API y cliente juntos |
| D-C2 | Librería de componentes | Mantine (muy completa para back-office). Alternativa: shadcn/ui, con más control visual y más trabajo propio |
| D-C3 | Dónde guardar el refresh token | MVP: `sessionStorage` con access token en memoria y CSP estricta. Objetivo: cookie `HttpOnly; Secure; SameSite=Strict` emitida por el API, que requiere cambiar F01 |
| D-C4 | Idioma de la UI | Español por defecto con i18n (`react-i18next`) desde C0, porque `users.language` ya existe |
