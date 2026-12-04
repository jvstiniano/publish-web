# Contrato del Cliente Web - MyPublish (Olas 0 a 6: hasta F20, F24 y F25)

**Fuentes:** `docs/plan_implementacion_api.md`, `docs/prd_mypublish.md`, el catálogo del `README.md` y el OpenAPI generado por el API (`GET /openapi.json`).
**Alcance:** F00 a F20, F24 y F25. De la Ola 5 solo se incluye F20: plazos de producción y alertas. La Ola 6 está completa: F24 (conector de maquetación) y F25 (maquetador web y PDF web). El contrato describe capacidades del API, no pantallas React ya implementadas. Incluye además la mejora M2 (catálogo tipográfico por marca) de `docs/propuesta_plan_mejora_api.md`.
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
| 409 | Conflicto: duplicado, en uso por otro registro, solapamiento, transición inválida, activo bloqueado por otro usuario o sin check-out (§5, F11: el problema trae `code`) | Mostrar `detail`; refrescar los datos afectados |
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
| `GET /trash` | Filtra por `read` (el `total` cuenta solo lo visible) |
| `POST /trash/{asset_id}/restore` | `delete` (el mismo permiso que envía el activo a la papelera) |
| `DELETE /trash/{asset_id}` (purga definitiva) | Solo administrador del sistema o de la marca del activo; tener todos los permisos en un perfil no basta |
| `GET /assets/{id}/fit` | `read` |
| Crear, modificar, mover o borrar un placement | `edit_geometry` en el contexto de la **página** (marca, ejemplar, sección y estado de la página); para mover a otra página, también en la página destino |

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
| `GET /assets/{asset_id}` | P(read) | | Detalle con `content_blocks`, métricas y `lock` (el bloqueo vigente, o `null`; ver F11) |
| `PATCH /assets/{asset_id}` | P(edit) + check-out propio | | Guardar (nueva versión menor si algo cambia); sin el check-out responde `409` (ver F11) |
| `DELETE /assets/{asset_id}` | P(delete) | | Enviar a la papelera |
| `GET /assets/{asset_id}/versions` | P(read) | ✓ | Historial, más reciente primero |
| `GET /assets/{asset_id}/versions/{version_id}` | P(read) | | Versión con contenido |
| `GET /assets/{asset_id}/versions/diff?from_version_id&to_version_id` | P(read) | | Diff unificado de `plain_content` |
| `POST /assets/{asset_id}/versions/{version_id}/restore` | P(edit) + check-out propio | | Restaurar (crea una versión nueva); sin el check-out responde `409` (ver F11) |
| `GET /assets/{asset_id}/members?asset_type` | P(read), filtra `listed` | | Miembros del dossier (`asset_type=task` lista sus tareas) |
| `POST /assets/{asset_id}/members` (`{ asset_id }`) · `DELETE /assets/{asset_id}/members/{member_id}` | P(edit) | | Agregar o quitar miembros |
| `POST /assets/{asset_id}/tasks` | P(edit) | | Crear tarea en el dossier, ruteada a un usuario **o** un grupo |
| `GET /assets/{asset_id}/issues` · `POST` (`{ issue_id }`) · `DELETE /assets/{asset_id}/issues/{issue_id}` | P(read) / P(edit) | | Ejemplares adicionales |

**`content_blocks` por tipo de activo** (claves desconocidas → `422`; las ausentes quedan ausentes):

| `asset_type` | Bloques |
|--------------|---------|
| `article` | `kicker` (volanta), `headline` (titular), `standfirst` (bajada), `body` (cuerpo), `highlights` (destacados, un párrafo cada uno), `byline` (firma), `captions` (epígrafes, un párrafo cada uno). Cada bloque es un `doc` de TipTap (ver abajo) |
| `image` | `caption`, `credit` |
| `task` | `description` |
| `dossier` | `summary` |
| `layout`, `ad`, `template` | Ninguno (`{}`) |

**Bloques de texto del artículo: JSON nativo de TipTap.** La web guarda lo que devuelve `editor.getJSON()`, sin traducir. Esquema del editor:

- Nodos: `doc`, `paragraph`, `text` y `hardBreak` (salto de línea dentro del párrafo) en todos los bloques; `heading` con `attrs: { level: 2 }` (intertítulo) **solo en `body`**. Configurar TipTap con `StarterKit` reducido a esos nodos y `Heading.configure({ levels: [2] })` solo en el editor del cuerpo.
- Sin formato: no hay negrita, cursiva, enlaces, listas ni alineación. El redactor solo escribe texto y decide dónde va un intertítulo; el estilo lo pone InDesign según la caja (snippet). Cualquier otro nodo, marca o atributo es `422`.
- Las únicas marcas son las del control de cambios (`insertion`, `deletion`, ver F14), como mucho una por nodo de texto.
- Ejemplo de `body`: `{ "type": "doc", "content": [ { "type": "paragraph", "content": [ { "type": "text", "text": "El ministro anunció el plan." } ] }, { "type": "heading", "attrs": { "level": 2 }, "content": [ { "type": "text", "text": "Las cifras" } ] } ] }`.
- Un `422` lista cada error con su ruta, por ejemplo `["content_blocks", "body", "content", 0, "heading", "attrs", "level"]`.

Reglas para la UI:

- Las métricas (`word_count`, `char_count`, `line_count`, `paragraph_count`) y `plain_content` las calcula el servidor: párrafos e intertítulos en orden, uno por línea, sin el texto suprimido y con el `hardBreak` como salto de línea. El editor puede mostrar un conteo local mientras se escribe, pero el valor oficial es el de la respuesta.
- Sin `state_id`, el activo nace en el estado de menor `sort_order` de su tipo.
- La versión se muestra como `major_version.minor_version`. Un `PATCH` que no cambia nada no crea versión.
- `issue_id` es el ejemplar principal; los adicionales viven en `/assets/{id}/issues`.
- Un miembro de dossier es un activo de la misma marca que no es dossier; agregarlo dos veces da `409`.
- Tras `DELETE`, el activo responde `404`: quitarlo de las cachés de listado.
- Guardar (`PATCH`) y restaurar exigen tener el check-out del activo (ver F11 más abajo). Crear activos, miembros, tareas, ejemplares adicionales y borrar no lo exigen.
- Para subir archivos a activos `image` o `ad`, ver F16 y F17. Este flujo no admite `layout`.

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

### Ola 4 — F11 Check-out / Check-in

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `POST /assets/{asset_id}/checkout` (cuerpo opcional `{ lock_mode?, app_name? }`) | P(edit) | | Abrir para editar: toma el bloqueo y devuelve `LockRead` |
| `POST /assets/{asset_id}/heartbeat` | P(edit) | | Mantener vivo el bloqueo mientras el editor sigue abierto |
| `POST /assets/{asset_id}/checkin` | P(edit) | | Cerrar el editor: libera el bloqueo (`204`) |
| `POST /assets/{asset_id}/abort-checkout` | A o administrador de la marca del activo | | Liberar el bloqueo de otro usuario (`204`); otro perfil recibe `403` aunque tenga todos los permisos |
| `GET /assets/{asset_id}/lock` | P(read) | | Quién tiene el activo y desde cuándo; `404` si no hay un bloqueo vigente |

`LockRead`: `asset_id`, `user_id`, `full_name` (nombre para mostrar del titular), `lock_mode` (`edit`, `offline`, `ai_processing` o `layout_engine`; `edit` por defecto), `app_name`, `locked_at` y `expires_at`. `GET /assets/{asset_id}` trae el mismo objeto en `lock` (o `null`), así que el detalle ya dice si el activo está bloqueado; el listado no lo incluye.

Códigos de los `409` (el problema agrega `code`):

| `code` | Cuándo | Miembros extra del problema |
|--------|--------|-----------------------------|
| `asset_locked` | Otro usuario tiene un bloqueo vigente: al hacer `checkout`, `heartbeat` o `checkin`, y al guardar o restaurar | `user_id`, `full_name`, `locked_at` del titular |
| `asset_not_checked_out` | El activo está libre o el bloqueo del usuario venció: al hacer `heartbeat` o `checkin`, al guardar o restaurar, y al usar `abort-checkout` sobre un activo sin bloqueo | — |

Reglas para la UI:

- Flujo del editor: `checkout` al abrir; `heartbeat` periódico mientras sigue abierto; `checkin` al cerrar. El bloqueo vence tras un periodo de inactividad que fija el servidor (30 minutos por defecto, `ASSET_LOCK_TTL_MINUTES`); la respuesta trae `expires_at`, así que conviene enviar el `heartbeat` bastante antes (por ejemplo a la mitad del tiempo restante).
- Si `checkout` responde `409 asset_locked`, abrir el activo en modo solo lectura y mostrar "Bloqueado por `full_name` desde `locked_at`". El titular que repite `checkout` solo renueva su bloqueo (`200`), así que es seguro llamarlo de nuevo al recargar.
- Guardar (`PATCH`) y restaurar exigen que el usuario tenga el bloqueo vigente; los administradores tampoco se lo saltan. Sin él, el `409` no escribe nada. Con `asset_not_checked_out`, el bloqueo venció (por ejemplo por pérdida de conexión): volver a hacer `checkout` antes de reintentar, y si falla con `asset_locked`, conservar el borrador local y avisar quién lo tiene. Con `asset_locked`, otro usuario tomó el activo tras el vencimiento.
- Un bloqueo vencido no bloquea a nadie: `GET .../lock` responde `404` y cualquiera con `edit` puede tomarlo.
- Crear activos, miembros, tareas, ejemplares adicionales y borrar no exigen bloqueo.
- Al recibir `asset.lock_changed` (F19), volver a pedir el bloqueo o el detalle; el evento no identifica al titular ni sustituye el heartbeat del editor.

### Ola 4 — F12 Motor de estados y ruteo

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `POST /assets/{asset_id}/state` (cuerpo opcional `{ state_id?, comment? }`) | P(change_state_forward) o P(change_state_backward) según la dirección | | Cambiar el estado del activo; devuelve el detalle del activo (`AssetDetail`) con todos los efectos aplicados |

`StateChange`: `state_id` (entero; omitido o `null` = el `next_state_id` del estado actual) y `comment` (hasta 255 caracteres; queda en la auditoría y en la versión permanente si el estado la crea).

Transiciones válidas desde el estado actual: las filas de `workflow_transitions` con `from_state_id` igual al estado actual (su `direction` dice si es hacia adelante o hacia atrás) y el `next_state_id` del estado, que cuenta como hacia adelante. La UI debe ofrecer solo esos destinos: `GET /workflow-states/{state_id}/transitions` más `next_state_id` de `GET /workflow-states/{state_id}`.

Errores:

| Código | `code` | Cuándo | Miembros extra del problema |
|--------|--------|--------|-----------------------------|
| `409` | `invalid_transition` | El destino no es una transición del estado actual (incluido el mismo estado o un estado de otro flujo), o se omitió `state_id` y el estado no tiene `next_state_id`. No cambia nada | `from_state_id`, `to_state_id` (`null` si no hay siguiente) |
| `409` | `asset_locked` | Otro usuario tiene un bloqueo vigente (igual que en F11) | `user_id`, `full_name`, `locked_at` del titular |
| `409` | — | El estado crea una versión permanente y el activo ya está en la versión mayor `32767` | — |
| `403` | — | Falta `change_state_forward` o `change_state_backward` en el estado actual del activo (`Missing permission: <clave>.`); quien no tiene ninguna de las dos recibe `403` aunque el destino no sea válido | — |
| `422` | — | `state_id` no existe, o el cuerpo no es válido | `errors` |

Efectos al entrar a un estado (en el orden del servidor):

- **Ruteo (*Route To*)**: si hay una regla de `routing_rules` para el estado, `routed_to_user_id` o `routed_to_group_id` cambian (el otro queda en `null`); sin regla, el ruteo no cambia. Gana la regla más específica (ejemplar y sección, ejemplar, sección, ninguno).
- **Versión permanente**: si el estado tiene `create_permanent_version`, el activo pasa a la versión `N.0` (`major_version + 1`, `minor_version = 0`) y el historial suma una versión con `is_permanent = true`; los guardados siguientes son `N.1`, `N.2`… Con `remove_intermediate_versions` también se borran las versiones no permanentes de las mayores anteriores, así que la UI debe volver a pedir `GET /assets/{id}/versions`. Un cambio de estado normal no crea versiones.
- **Envío automático**: si el estado tiene `auto_send_to_next` y `next_state_id`, el servidor sigue solo al siguiente estado (sin pedir permiso) y aplica también sus efectos, hasta un estado sin la marca; cada estado se visita una sola vez por solicitud. La respuesta trae el estado final: no asumir que `state_id` es el destino pedido.
- **Salida**: si el estado tiene `is_output_trigger`, el activo queda con `is_closed = true` y se encola la generación del PDF (job `asset_output`). Para un documento de maquetación (`layout`) el job se completa sin generar nada, porque el PDF web lo exporta y lo entrega el cliente (F25); para otros tipos de activo sigue fallando como `output_not_implemented`. Pasar luego a otro estado no reabre el activo.

Reglas para la UI:

- No hace falta `checkout` para cambiar de estado, pero si otro usuario tiene el bloqueo vigente el cambio responde `409 asset_locked`. El bloqueo propio se conserva.
- Dos cambios simultáneos del mismo activo se serializan: el segundo se evalúa desde el estado en que quedó el activo, así que lo normal es un `409 invalid_transition`; ante ese error, recargar el detalle y los destinos válidos.
- Cada estado visitado (también los automáticos) deja una entrada `ChangeState` en la auditoría, con `from_state_id`, `to_state_id`, `automatic`, `comment` y, si aplica, `permanent_version` y `removed_versions`.
- Tras el cambio: invalidar el detalle del activo, su historial de versiones, el listado de activos y las bandejas por ruteo.

### Ola 4 — F13 Placements y Write-to-Fit

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /issue-pages/{page_id}/placements` | U | | Cajas de la página (arreglo plano, por `frame_order` y luego `id`) |
| `POST /issue-pages/{page_id}/placements` | P(edit_geometry) | | Agregar una caja (`PlacementCreate`) |
| `GET /placements/{placement_id}` | U | | Detalle de una caja |
| `PATCH /placements/{placement_id}` | P(edit_geometry) | | Mover, redimensionar o cambiar datos; con `issue_page_id`, pasar a otra página del mismo ejemplar (exige `edit_geometry` también en la página destino) |
| `DELETE /placements/{placement_id}` | P(edit_geometry) | | Quitar la caja (`204`) |
| `GET /assets/{asset_id}/fit` | P(read) | | Conteo actual del texto frente a la capacidad de sus cajas |

`PlacementCreate`: `placement_type` (`article_frame`, `image_frame`, `ad_slot` o `graphic_rule`), `width` y `height` (obligatorios, en mm), `pos_left` y `pos_top` (por defecto 0), `columns_count` (1), `frame_order` (0), `element_name`, `element_guid`, `frame_id`, `layer_name`, `content_dx`, `content_dy`, `scale_x`, `scale_y`, `char_capacity`, `overset_height`, `overset_lines`, `style_overrides`, `geometry_snapshot`, más la referencia del tipo: `placed_asset_id` (`article_frame`: un activo `article`; `image_frame`: un activo `image`), `ad_booking_id` (`ad_slot`: una reserva del mismo ejemplar; ninguno para `graphic_rule`) y `layout_asset_id` opcional. Cada tipo admite solo su referencia. `overset_chars` no se envía: lo calcula el servidor. `PlacementRead` devuelve todas las columnas, incluidos `char_capacity` y los cuatro `overset_*`. `PlacementUpdate` admite los mismos campos salvo el tipo, `placed_asset_id` y `ad_booking_id`, que no cambian.

`FitRead`: `asset_id`, `word_count`, `char_count`, `line_count`, `char_capacity` (suma de las capacidades de las cajas `article_frame` del activo), `difference` (`char_count - char_capacity`), `status` y `frames` (`id`, `issue_page_id`, `page_number`, `frame_id`, `char_capacity`, `overset_chars`; por página, luego `frame_order` y luego `id`). Un activo sin cajas de artículo responde `null` en `char_capacity`, `difference` y `status`.

| `status` | Cuándo | Qué muestra la UI |
|----------|--------|-------------------|
| `overset` | `char_count > char_capacity` | Alerta de desborde: `difference` caracteres de más |
| `short` | `char_count < char_capacity × (1 − margen)`; el margen es `FIT_SHORT_RATIO` (10 % por defecto) | Aviso de texto demasiado corto |
| `fits` | Cualquier otro caso (incluida la capacidad exacta) | Sin alerta |

Códigos de error:

| Código | Cuándo |
|--------|--------|
| `403` | Falta `edit_geometry` en la página (`Missing permission: edit_geometry.`), o `read` en el activo al pedir `fit` |
| `404` | La página, la caja o el activo no existen (un activo en la papelera también) |
| `422` | Tipo o referencia que no corresponde (activo de otro tipo o de otra marca, reserva de otro ejemplar, referencia que sobra o falta); `width` o `height` no positivos; posición negativa; la caja se sale de la página (`pos_left + width > ancho de la página` o `pos_top + height > alto`); `null` en un campo obligatorio; campos desconocidos; mover a una página de otro ejemplar |

Reglas para la UI:

- La geometría va en milímetros, la misma unidad que `width` y `height` de la página. Una caja que termina exactamente en el borde es válida; las cajas pueden solaparse entre sí (las reservas publicitarias no).
- **Capacidad.** La herramienta de maquetación es la autoridad: una `char_capacity` enviada se guarda tal cual. Si una caja `article_frame` se crea sin ella, el servidor la estima como `floor(width × height × FIT_CHARS_PER_MM2)` (0,55 por defecto). Al cambiar `width` o `height` sin enviar `char_capacity`, la vuelve a estimar. Los otros tipos quedan en 0 salvo que se envíe una.
- **Después de redimensionar una caja**, la siguiente consulta a `GET /assets/{id}/fit` ya muestra la capacidad nueva: invalidar `fit`, el detalle del activo y las cajas de la página. Lo mismo vale tras guardar o restaurar el texto: el servidor recalcula `overset_chars`.
- **Desborde.** `overset_chars` es `max(0, char_count − capacidad total del activo)` y se guarda en la **última** caja del activo (mayor orden de página, luego `frame_order`, luego `id`); las demás quedan en 0. `overset_height` y `overset_lines` los informa el cliente tal cual (0 por defecto).
- **`placed_page_range`** del activo (en `GET /assets/{id}`) lo mantiene el servidor al crear, mover o borrar cajas: folios de las páginas con cajas del activo, en orden de página, con las consecutivas juntas (`3`, `3-4`, `2-3, 7`); `null` si no tiene ninguna. Si pasa de 50 caracteres se corta en el último elemento completo con `…`. Reordenar el planillo, insertar o borrar pliegos y asignar folios (`folio_start`) también lo recalculan, junto con `overset_chars`, para todos los activos con cajas en ese ejemplar y en la misma operación (borrar pliegos elimina las cajas de esas páginas y recalcula el resto); una asignación solo de sección no cambia nada. Tras esas operaciones del planillo, invalidar también el detalle y `fit` de los activos colocados. Borrar un ejemplar, canal o marca desde la estructura editorial no recalcula el rango de los activos ubicados en él.
- Borrar pliegos del planillo borra también las cajas de esas páginas. Una reserva publicitaria ubicada sigue bloqueando el borrado (`409`); un `ad_slot` por sí solo no.
- Al mover una caja, refrescar origen y destino. Las demás sesiones reciben invalidaciones `placement.changed` de los ámbitos afectados (F19), no los IDs de las cajas ni de las páginas.
- Escribir cajas no exige `checkout` del activo.

### Ola 4 — F14 Notas adhesivas y control de cambios

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `POST /annotations` | U (+ P(read) en el activo si lo hay) | | Crear una nota o un mensaje (`AnnotationCreate`) |
| `GET /annotations?asset_id&issue_page_id&ad_booking_id&is_resolved&annotation_type&recipient=me&author=me` | U, filtra por `read` del activo | ✓ | Notas más recientes primero; `recipient=me` es la bandeja de entrada |
| `GET /annotations/{annotation_id}` | U | | Detalle de una nota |
| `PATCH /annotations/{annotation_id}` | Autor o administrador | | Cambiar `message`, `severity`, `color`, anclajes o `expires_at` |
| `DELETE /annotations/{annotation_id}` | Autor o administrador | | Borrar la nota (`204`) |
| `POST /annotations/{annotation_id}/resolve` | U que ve la nota | | Marcar como resuelta |
| `POST /annotations/{annotation_id}/reopen` | U que ve la nota | | Reabrir |

`AnnotationCreate`: al menos uno de `asset_id`, `issue_page_id` o `ad_booking_id`; `message` (obligatorio, sin espacios sobrantes); `annotation_type` (`sticky_note` por defecto, o `user_message`); `severity` (`info` por defecto, `warning` o `error`); `color` (`#RRGGBB`); `recipient_user_id`; `anchor_x`, `anchor_y`, `box_left`, `box_top`, `box_width`, `box_height` (≥ 0, por defecto 0); `expires_at` (con zona horaria). `AnnotationRead` expone, además, `id`, `author_user_id` (puede ser `null` para alertas de sistema), `page_number`, `is_resolved`, `resolved_by_user_id`, `resolved_at`, `created_at` y `updated_at`. `AnnotationUpdate` admite `message`, `severity`, `color`, los seis anclajes y `expires_at`; los destinos, el tipo y el destinatario no cambian. `null` limpia `color` y `expires_at`; en los demás campos es `422`. Las alertas `deadline_alert` de F20 son de solo lectura.

**Anclajes.** Las mismas seis columnas significan dos cosas según el destino:

| Nota con | `anchor_y` | `anchor_x` | `box_*` |
|----------|-----------|-----------|---------|
| Una página (con o sin activo) | Milímetros sobre la página; entre 0 y el alto | Milímetros sobre la página; entre 0 y el ancho | Milímetros; `box_left + box_width` ≤ ancho y `box_top + box_height` ≤ alto de la página |
| Solo un activo | Índice del párrafo (desde 0) del texto del activo; menor que `paragraph_count`; entero | Desplazamiento en caracteres dentro del párrafo; entero | Se guardan tal cual (≥ 0) |
| Solo una reserva | Se guarda tal cual (≥ 0) | Se guarda tal cual (≥ 0) | Se guardan tal cual (≥ 0) |

En una nota de activo los anclajes se validan solo si el cliente los envía: sin ellos la nota queda en `0, 0` ("sin anclar"). `page_number` lo llena el servidor con el folio de la página cuando es numérico (`null` para `iv`, `A-3` o una nota sin página).

Códigos de error:

| Código | Cuándo |
|--------|--------|
| `401` | Sin token |
| `403` | Escribir (crear, `PATCH`, `DELETE`, `resolve`, `reopen`) una nota de un activo sin `read` sobre él (`Missing permission: read.`); `PATCH` o `DELETE` sin ser el autor ni administrador (`Only the author or an administrator can do this.`) |
| `404` | La nota no existe, o es de un activo sin `read` para quien lee, o es de un activo en la papelera |
| `409` | `annotation_already_resolved` (resolver una nota resuelta) o `annotation_not_resolved` (reabrir una abierta); el campo `code` del problema distingue ambos |
| `422` | Sin destino (`An annotation needs a target: asset_id, issue_page_id or ad_booking_id.`); destino que no existe o activo en la papelera; destinos de distinta marca o ejemplar; tipo reservado al sistema (`ai_preflight_flag`, `ad_approval_note`) o desconocido; `user_message` sin destinatario, o destinatario inexistente o inactivo; anclaje fuera de la página o del texto, o no entero en una nota de activo; `severity` o `color` inválidos; `message` vacío; campos desconocidos |

Reglas para la UI:

- Visibilidad: las notas de un activo se ven con `read` sobre el activo; las de páginas y reservas las ve cualquier usuario autenticado. Las notas de un activo en la papelera desaparecen. El listado ya trae solo las notas visibles y `total` cuenta solo esas. Quien recibe un mensaje sobre un activo que no puede leer no lo ve en su bandeja.
- Editar y borrar: solo el autor, los administradores del sistema y los administradores de la marca (la marca sale del activo, o de la página, o de la reserva). Tener un perfil con todos los permisos no basta. Resolver y reabrir los puede hacer cualquiera que vea la nota; `resolved_by_user_id` es quien resolvió.
- Un `PATCH` que no cambia nada no escribe nada ni mueve `updated_at`; cualquier cambio sí lo mueve. Dos usuarios que resuelven a la vez: uno recibe `200` y el otro `409`.
- Crear una nota con activo y página a la vez usa las reglas de la página para los anclajes. Si el activo tiene ejemplar, la página debe ser de ese ejemplar o de uno de sus ejemplares adicionales; un activo sin ejemplar sirve con cualquier página de su marca.
- `expires_at` se guarda y se devuelve; el servidor no oculta ni borra las notas vencidas: filtrarlas en el cliente si hace falta.
- F19 no emite eventos de notas: refrescar el listado tras escribir.

**Control de cambios en `content_blocks` (G5).** Son marcas de TipTap sobre los nodos de texto de los bloques del artículo: `{ "type": "insertion" | "deletion", "attrs": { "id", "user_id", "created_at" } }`, como mucho una por nodo. El texto suprimido sigue en el bloque, marcado, hasta que se acepta el cambio. TipTap no trae estas marcas (su control de cambios es de pago): la web las define como dos `Mark` propias con esos nombres y atributos.

| Atributo | Tipo | Significado |
|----------|------|-------------|
| `id` | UUID (texto) | Identificador del cambio; opcional al crearlo, el servidor lo asigna (uno por nodo). Un mismo `id` puede abarcar varios nodos de texto de un bloque (por ejemplo, alrededor de un `hardBreak`), pero siempre del mismo tipo y en un solo bloque (`422` si no) |
| `user_id` | entero | Autor; **lo pone el servidor** |
| `created_at` | fecha y hora | Momento del guardado en que apareció la marca; **lo pone el servidor** |

Reglas para la UI:

- La autoría no se puede falsificar: al guardar (`POST /assets`, `PATCH /assets/{id}`), una marca cuyo `id` ya está en el contenido guardado del activo y cuyos tipo, bloque y texto cubierto (sus nodos unidos en orden) no cambian conserva su `user_id` y `created_at` aunque el cliente envíe otros y aunque el texto se haya movido. Si el cliente reescribe el cambio de una marca existente, la marca pasa a ser de quien guarda. Cualquier otra marca es nueva: recibe el `user_id` de quien guarda, la hora del guardado y, si no traía, un `id` nuevo. Un `user_id` o `created_at` enviado por el cliente se ignora. Enviar de nuevo el contenido tal como se recibió no es un guardado (no crea versión).
- Una marca que se quitó en un guardado y vuelve en uno posterior cuenta como nueva y queda a nombre de quien la envía.
- Restaurar una versión devuelve sus marcas tal como se guardaron, con sus autores y horas originales.
- `plain_content`, las métricas, el desborde y el ajuste cuentan el texto tal como se imprimirá: el insertado cuenta y el suprimido no. Aceptar una inserción es guardar su texto sin la marca; aceptar una supresión es guardar sin ese texto. Rechazar es lo inverso.
- **Color por autor.** El servidor no guarda colores. El cliente asigna uno por `user_id` con la paleta `["#2563EB", "#DC2626", "#16A34A", "#9333EA", "#EA580C", "#0891B2", "#CA8A04", "#DB2777", "#4F46E5", "#65A30D", "#0D9488", "#7C3AED"]` y el índice `(user_id − 1) mod 12`, así que cada autor tiene siempre el mismo color y hasta 12 autores distintos no se repiten. `users.track_changes_color` es la preferencia de cada usuario y solo los administradores pueden listar usuarios (brecha B5), por eso no sirve como fuente de los colores de otros autores.

### Ola 4 — F15 Papelera

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /trash?brand_id&issue_id&asset_type` | U, filtra por `read` del activo | ✓ | Papelera: los activos eliminados, el borrado más reciente primero |
| `POST /trash/{asset_id}/restore` | P(delete) | | Restaurar un activo (`200`, devuelve el activo) |
| `DELETE /trash/{asset_id}` | A o administrador de la marca del activo | | Purgar definitivamente (`204`); no se puede deshacer |

`TrashItem`: `id`, `name`, `asset_type`, `brand_id`, `issue_id`, `section_id`, `deleted_at`, `deleted_by` (el usuario que lo eliminó), `purge_after` y `has_permanent_version`. No trae el contenido: para verlo, restaurar el activo. Enviar un activo a la papelera sigue siendo `DELETE /assets/{asset_id}` (`204`, y después `404`).

Códigos de error:

| Código | Cuándo |
|--------|--------|
| `401` | Sin token |
| `403` | Restaurar sin `delete` sobre el activo (`Missing permission: delete.`); purgar sin ser administrador del sistema ni de la marca del activo (`Only administrators can do this.`) |
| `404` | El activo no existe **o no está en la papelera** (`Asset N is not in the trash.`); también un activo vivo. Se responde antes que cualquier `403` |
| `409` | La purga choca con una clave que restringe el borrado (`The request conflicts with existing data.`), o el activo volvió a ubicarse en el planillo mientras esperaba los bloqueos: no cambia nada, reintentar |
| `422` | Id inválido, `asset_type` desconocido o `limit`/`offset` fuera de rango |

Reglas para la UI:

- Un activo en la papelera no aparece en ningún listado (activos, miembros y tareas de un dossier, notas y bandejas) y todos sus `GET /assets/{id}...` responden `404`; solo se ve en `/trash`. Las cajas del planillo que lo usan siguen en sus páginas hasta que se purga. La búsqueda (F18) tampoco los mostrará.
- **Retención.** `purge_after` es `deleted_at` más los días `auto_purge_trash_days` de la marca (30 por defecto, configurable por marca; el job `trash_purge` lo aplica). Es `null` cuando la marca tiene `0` (no purga automáticamente) o cuando el activo tiene una versión permanente (`has_permanent_version`): **las versiones permanentes no se purgan automáticamente**; esos activos quedan en la papelera hasta que un administrador los purgue a mano. Mostrar "se purga el …" solo si `purge_after` no es `null`, y avisar de que purgar es definitivo (se llevan las versiones, el check-out, las notas y las cajas del planillo del activo).
- **Restaurar** deja el activo igual que estaba (versiones, relaciones de dossier, ejemplares adicionales, cajas y notas) y no crea una versión; el único cambio es `updated_by` (quien restaura). Tras restaurar: invalidar la papelera, el listado de activos, el dossier que lo contenía y las notas del activo. Si otro usuario lo purgó antes, la respuesta es `404`.
- **Purgar** quita el activo y, por cascada, sus versiones (también las permanentes), el bloqueo de check-out, las relaciones, los ejemplares adicionales, las notas y las cajas del planillo (se recalculan `placed_page_range` y el desborde de los demás activos afectados). Una página cuyo `layout_asset_id` apuntaba a él y una reserva con `ad_asset_id` quedan sin ese vínculo (`null`). Purgar un dossier no purga a sus miembros. Los archivos guardados se borran después de confirmar la purga; si un archivo no se puede borrar, la purga igual vale.
- La auditoría guarda `RestoreObject` y `PurgeObject`; las purgas del job no tienen usuario (`system`). El historial de auditoría sobrevive a la purga.
- El job `trash_purge` no tiene programación propia: lo encola un cron del despliegue. La UI no lo llama; solo refleja su efecto en `/trash`.

### Ola 4 — F17 Artes publicitarias y aprobación opcional

1. Crear un activo `ad`, tomar su check-out y cargar el archivo con `POST /assets/{id}/file`.
   Los avisos admiten PDF; se conserva el original sin rasterizarlo. Los archivos cifrados,
   de varias páginas o no medibles quedan para revisión técnica y no pueden aprobarse.
2. Un administrador vincula el PDF/TIFF con `PUT /ad-bookings/{id}/art`, cuerpo `{"asset_id": 123}`.
   `GET /ad-bookings/{id}/art` devuelve la versión entregada y su validación.
3. La retícula de la marca define módulos/columnas y tamaño físico de página. El aviso ocupa
   exactamente los módulos/columnas contratados; el archivo debe ajustarse proporcionalmente,
   sin recortes ni deformación. No se exige igualdad de milímetros nativos ni margen de ±0,5 mm.
   Una incompatibilidad queda en `in_review` con `ad_approval_note` de severidad `error`.
4. La aprobación externa solo se solicita cuando corresponde. Un administrador envía
   `POST /ad-bookings/{id}/approval` con `contact_name` y `contact_email`; el servidor remite
   un código de seis dígitos al correo designado. `GET /ad-bookings/{id}/approval` consulta
   la evidencia registrada. El cliente no necesita una cuenta interna.
5. La aplicación web debe implementar `/ad-approvals/{public_approval_uid}`. El UUID por sí solo
   no permite consultar el arte ni decidir. El frontend intercambia el código mediante
   `POST /public/ad-approvals/{uid}/verify` y usa el token devuelto como `Authorization: Bearer ...`:
   `GET /public/ad-approvals/{uid}`, `GET .../{uid}/content` y `POST .../{uid}/decision`.
   La decisión admite `approved` o `rejected` y un comentario opcional.
6. Los códigos y tokens caducan; el código se consume al verificar y el token al decidir.
   Se registra nombre, correo verificado, fecha, comentario y versión exacta del arte. Verificar
   acceso al correo no demuestra identidad legal ni facultades de representación. La aprobación
   del cliente nunca omite errores técnicos. Un cambio de archivo o de tamaño contratado exige
   nueva validación; una revisión externa previamente solicitada no se cancela silenciosamente.

El backend configura el relay SMTP y el remitente por entorno; el relay gestiona Gmail.
Sin configuración o ante un fallo de correo, solicitar aprobación devuelve `503` y no persiste
la solicitud nueva. No se incluyen la interfaz pública ni una prueba de composición de página.

### Ola 4 — F16 Imágenes y renditions

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `POST /assets/{asset_id}/file` | P(edit) y check-out del activo | | Subir (o reemplazar) el archivo de un activo `image` o `ad` (`multipart/form-data`, campo `file`); responde `202` |
| `GET /assets/{asset_id}/renditions?major&minor` | P(read) | | Listar las renditions de la versión actual, o de otra versión con `major` y `minor` |
| `GET /assets/{asset_id}/renditions/{rendition_id}/content` | P(read) | | Descargar los bytes de una rendition con su `Content-Type` |

El archivo se sube a un activo que ya existe (`POST /assets` con `asset_type` `image` o `ad`); crear el activo y subir el archivo en un solo paso no existe por ahora. Subir es **un guardado**: hay que tener el check-out del activo, y la respuesta es:

```json
{ "asset_id": 12, "version": { "id": 40, "major_version": 0, "minor_version": 2, "storage_key": "assets/12/0.2/native.jpg", "file_format": "image/jpeg", "file_size_bytes": 4821033, "...": "..." }, "job_id": 77 }
```

`RenditionRead`: `id`, `asset_id`, `major_version`, `minor_version`, `rendition_type`, `file_format` (tipo MIME), `file_size_bytes`, `width`, `height`, `dpi` y `created_at`. `width`, `height` y `dpi` son `null` en la rendition `native` hasta que el job termina.

Códigos de error:

| Código | Cuándo |
|--------|--------|
| `401` | Sin token |
| `403` | Sin `edit` (subir) o sin `read` (listar y descargar) sobre el activo: `Missing permission: <clave>.` |
| `404` | El activo no existe o está en la papelera; una rendition que no existe o es de otro activo (`Rendition N of asset M not found.`); una versión que el activo no tiene (`Version X.Y of asset N not found.`); el archivo guardado ya no está |
| `409` | Subir sin el check-out: `asset_not_checked_out`, o `asset_locked` si lo tiene otro usuario (mismo cuerpo que F11) |
| `413` | El archivo supera `UPLOAD_MAX_BYTES` (100 MiB por defecto): `The file is larger than the limit of N bytes.` |
| `422` | Falta el campo `file`; el activo no es `image` ni `ad` (`Only image and ad assets take a file; this one is an article.`); archivo vacío (`The file is empty.`); formato no admitido: `unsupported_file_format` en `code` |

Reglas para la UI:

- **Formatos.** Para imágenes se aceptan JPEG, PNG, TIFF y WebP; `ad` también admite PDF (F17), sin generar miniatura ni vista previa del PDF. El API detecta el formato por los bytes: cambiar el MIME no convierte un GIF en un JPEG. La validación local no sustituye las respuestas `413` y `422`.
- **Subir es un guardado.** Hace `minor_version + 1`, escribe una fila en el historial con `storage_key`, `file_format` y `file_size_bytes`, registra la rendition `native` de esa versión y encola el job `image_rendition`; la auditoría guarda `SaveObject` con `details.fields` `["file_format", "file_size_bytes", "storage_key"]`. Subir otra vez reemplaza el archivo en una versión nueva y las anteriores conservan el suyo. Un `PATCH` sigue sin aceptar el archivo.
- **`202` no es "listo".** La miniatura y la vista previa las genera el job `image_rendition` en el worker: hasta que termina, `GET .../renditions` lista solo `native` (con `width`, `height` y `dpi` en `null`). La UI debe consultar de nuevo (por ejemplo, con un intervalo corto mientras falten `thumb` y `preview`) y mostrar un marcador mientras tanto. Si el job falla (archivo dañado: `image_corrupt`; demasiados píxeles: `image_too_large`), no aparecen `thumb` ni `preview`; el estado del job queda en la cola. Cuando el worker corre sin `JWT_SECRET_KEY` el job falla con `storage_not_configured`.
- **Renditions.** `native` es el archivo subido; `thumb` tiene el lado mayor de 256 px y `preview` de 1600 px, ambas en JPEG y sin ampliar nunca la imagen original (una imagen más chica se queda como está). CMYK y la transparencia se convierten a RGB (la transparencia sobre blanco). Para maquetar y listar, usar `thumb` y `preview`; el original (`native`) puede pesar decenas de MiB.
- **Guardados posteriores.** Editar el slugline u otros datos conservando el archivo copia las filas de renditions a la versión nueva en la misma transacción, sin duplicar archivos. Restaurar toma las renditions de la versión elegida; una versión permanente también las conserva. Si se guarda antes de terminar el job, este completa todas las versiones existentes que comparten el archivo, incluso si la consolidación eliminó la versión original de la subida. Una nueva subida inicia sus propias renditions y no hereda las del archivo anterior. Las versiones históricas que ya carecían de filas no se completan retroactivamente.
- **Información técnica.** Cuando el job termina, `metadata.image` del activo (y de esa versión) trae `width` y `height` en píxeles, `dpi` (resolución horizontal, `null` si el archivo no la trae), `color_space` (`RGB`, `CMYK`, `Grayscale`, `Indexed`, ...) y `credits` con los créditos incrustados EXIF/IPTC que existan: `creator`, `copyright`, `credit` y `caption` (`credits` es `{}` si no hay ninguno). La clave `image` es reservada: **un `PATCH` de `metadata` la conserva** aunque el cliente no la envíe o envíe otro valor; el resto del objeto se sigue reemplazando completo. Al formular el `PATCH`, enviar `metadata` sin `image` o con el valor leído es equivalente. No definir una propiedad personalizada llamada `image` en un tipo `image` o `ad`.
- **Descarga.** `.../content` devuelve los bytes con el tipo MIME de la rendition (`image/jpeg` para `thumb` y `preview`, el formato subido para `native`). Se pueden descargar también las renditions de una versión anterior (listarlas con `?major=&minor=`; un número omitido es el de la versión actual; una versión sin archivo devuelve `[]`). Como el token va en el encabezado `Authorization`, una etiqueta `<img src>` no sirve: pedir con `fetch` y mostrar con `URL.createObjectURL`.
- **Papelera.** Un activo en la papelera responde `404` en todos estos endpoints. Al purgarlo se borran sus renditions y los archivos de todas sus versiones (los de las renditions también), salvo un archivo que otro activo o versión todavía referencie.
- El job `image_rendition` no se programa a mano: lo encola cada subida y lo ejecuta el worker (`uv run python -m publish_api.jobs.worker`). La UI no lo llama.

---

### Ola 4 - F18 Búsqueda, bandejas y consultas guardadas

Usar `GET /search/assets` para la pantalla de búsqueda. Devuelve resúmenes ordenados por ID y admite `limit` (1–100, por defecto 50) y `offset` (por defecto 0). Tanto las filas como el total excluyen la papelera y requieren `listed`; para abrir el detalle sigue siendo necesario `read`.

| Filtro | Regla para la UI |
|---|---|
| `brand_id`, `issue_id`, `section_id`, `state_id`, `asset_type`, `routed_to_user_id` | Coincidencia exacta; el ejemplar es el principal y el usuario es el asignado directamente. |
| `q`, `advertiser_name` | Subcadena literal sin distinguir mayúsculas sobre `plain_content` o el anunciante de la reserva, respectivamente. `%` y `_` no son comodines. |
| `publication_date_from`, `publication_date_to` | Fechas de publicación del ejemplar principal, inclusivas; no son fechas de edición del activo. |
| `inbox=mine` o `inbox=my_group` | Asignación directa al usuario conectado o a uno de sus grupos actuales. No enviar IDs en su nombre. |

Los filtros se combinan con AND. Al cambiar filtros, reiniciar `offset`; omitir campos vacíos y no repetir parámetros escalares (`422`). Ejemplo: `GET /search/assets?asset_type=article&inbox=mine`.

| Operación | Acción del cliente |
|---|---|
| `POST /saved-queries` | Guardar una definición, no resultados. Ejemplo: `{"name":"Mis artículos","filter_definition":{"asset_type":"article","inbox":"mine"}}`. No incluir paginación en los filtros. |
| `GET /saved-queries` y `GET /saved-queries/{id}` | Mostrar definiciones propias, globales y compartidas con grupos actuales. Una definición no visible responde `404`. |
| `PATCH` o `DELETE /saved-queries/{id}` | El propietario gestiona su consulta personal; el administrador del sistema gestiona las globales. Compartir no concede edición. Al modificar filtros o grupos, enviar el conjunto completo; `shared_with_group_ids: []` deja de compartir. |
| `GET /saved-queries/{id}/results` | Ejecutar como el usuario actual, no como el propietario. Solo se admiten `limit` y `offset`, igual que al listar definiciones. |

Para compartir al crear, enviar `shared_with_group_ids` con grupos propios (un administrador puede seleccionar cualquier grupo existente). Solo un administrador puede crear con `is_global: true`. No reutilizar resultados en caché entre sesiones de usuarios distintos.

### Ola 4 - F19 Actualización en vivo

Abrir `GET /events` con `Authorization: Bearer <access_token>` mediante `fetch` en streaming o un cliente SSE que admita cabeceras. No usar el token en la URL ni `EventSource` nativo. `brand_id` e `issue_id` son filtros opcionales; si se envían ambos, el ejemplar debe pertenecer a la marca.

1. Al abrir o reconectar, esperar `ready` (`{"resync":true}`) y **después** volver a consultar las vistas visibles. No hay historial ni reproducción de eventos perdidos.
2. Cada evento de dominio contiene `brand_id` e `issue_id` (este último puede ser `null`). `asset.content_changed` agrega `asset_id`, `major_version` y `minor_version`; `print_output.stale` agrega `page_id` y, cuando se incluyen, `output_ids` (Mejora M5). Invalidar las consultas del ámbito y volver a leer por HTTP con los permisos actuales; no reconstruir objetos desde el evento.
3. Ante `auth_expired`, renovar la sesión antes de reconectar. Si llega `resync`, se corta el transporte o la apertura devuelve `503`, reconectar con espera progresiva y refrescar después del siguiente `ready`. Cerrar el stream al desmontar la vista, cambiar de ámbito o cerrar sesión.

| Evento | Consultas que conviene refrescar |
|---|---|
| `asset.lock_changed` | Bloqueo y detalle del activo abierto (F11). |
| `asset.content_changed` | Solo el activo indicado: trae `asset_id`, `major_version` y `minor_version` de la versión guardada o restaurada; requiere `read` sobre el activo. |
| `asset.state_changed` | Detalle, bandejas, búsqueda y vistas de workflow (F12/F18). |
| `placement.changed` | Cajas de las páginas afectadas y ajuste del texto (F13). |
| `booking.changed` | Reservas, estado del arte o de su aprobación (F17) y alertas comerciales del ejemplar (F20). |
| `page.changed` | Planillo, páginas, espacio publicitario afectado y sus alertas comerciales (F20). |
| `deadline.alert_changed` | Alertas de producción visibles del activo o de la página en el ámbito de marca y ejemplar (F20). |
| `print_output.stale` | Salidas de imprenta de la página indicada (M5). |

La notificación se intenta después del commit; un rollback no genera evento. El stream no confirma mutaciones ni anuncia que una miniatura esté lista. Para notas, papelera y renditions, mantener los refrescos de F14–F16.

### Ola 5 — F20 Plazos de producción y alertas

**Flujo en React:** editar el cierre del ejemplar y la política de marca en sus formularios existentes; mostrar los plazos que devuelve el API en activos; consultar por separado las alertas de producción y las comerciales del planillo. No calcular alertas ni decidir su visibilidad en el navegador.

#### Cierre y configuración

| Operación | Auth | Uso en la UI |
|---|---|---|
| `GET /issues/{issue_id}` · `PATCH /issues/{issue_id}` | U / A | Mostrar o cambiar `deadline`: fecha y hora ISO 8601 con zona o desfase; `null` elimina el cierre. |
| `PATCH /sections/{section_id}` · `PATCH /workflow-states/{state_id}` | A | Editar `relative_deadline_mins`: en sección, desfase respecto al cierre del ejemplar; en estado, margen respecto al cierre efectivo de la sección. |
| `POST /sections/{section_id}/state-deadlines` · `PATCH /section-state-deadlines/{deadline_id}` | A | Configurar la excepción sección–estado con `relative_deadline_mins`; al crear, `issue_id` acota al ejemplar y `null` deja la regla compartida. `calculated_deadline` es de solo lectura y queda en `null` en las reglas compartidas o sin cierre. |
| `GET /brands/{brand_id}` · `PATCH /brands/{brand_id}` | U / A | Leer y guardar la política usando los campos de marca de la tabla siguiente. |

El API suma al cierre del ejemplar el desfase de sección y **un solo** margen: excepción del ejemplar → excepción compartida → margen del estado. Los valores negativos adelantan el plazo. Ejemplo: cierre a las 23:00, sección `-60`, estado `-240` → plazo a las 18:00; una excepción `-120` reemplaza `-240` y da las 20:00.

| Campo de marca | Valor inicial | Efecto |
|---|---:|---|
| `deadline_soft_enabled` | `false` | Activa el aviso preventivo de producción. Desactivarlo no quita el plazo final ni la alerta crítica. |
| `deadline_soft_lead_minutes` | `120` | Minutos antes del plazo final para el aviso preventivo. |
| `artwork_alert_lead_minutes` | `60` | Minutos antes del cierre para mostrar arte faltante; no afecta la ubicación pendiente. |

Los dos valores en minutos son enteros de `1` a `2147483647`. En los formularios, mostrar fechas en la zona de visualización del usuario sin quitar el desfase al guardar. En listados y detalle de activos, usar `deadline`, `deadline_soft` (ambos pueden ser `null`) y `deadline_manually_changed` tal como los devuelve el API; no enviarlos en el formulario de activo. Cambiar o quitar el cierre recalcula los plazos automáticos sin crear versiones y conserva los valores manuales. Cambiar la política preventiva solo recalcula el plazo preventivo automático. Después de guardar el cierre o la política, invalidar las consultas afectadas en lugar de modificar los plazos en caché.

#### Alertas de producción

- En el activo: `GET /annotations?annotation_type=deadline_alert&asset_id={asset_id}`. En una página: `GET /annotations?annotation_type=deadline_alert&issue_page_id={page_id}`. La respuesta es paginada. En la página solo se proyectan alertas del layout vinculado si el usuario tiene `read` tanto en la página como en el layout.
- Mostrar `message` y `severity`: `warning` es preventiva y `error` es crítica. El mismo aviso escala sin duplicarse si se vence el plazo; el activo debe seguir abierto y tener un paso efectivo hacia adelante. Una página sin layout no genera un atraso editorial propio.
- Son avisos del sistema: `author_user_id` y `recipient_user_id` son `null`. No mostrar acciones de edición, resolución o borrado, ni enviarlos a la bandeja de mensajes privados. F20 no envía correos.
- Ante `deadline.alert_changed` o el `ready` posterior a una reconexión de F19, volver a consultar las alertas visibles. El evento solo trae el ámbito, no la anotación. La aparición depende del proceso de escaneo del servidor (cada cinco minutos por defecto, configurable por instalación), no de un temporizador de React.

#### Alertas comerciales del planillo

`GET /issues/{issue_id}/flatplan/alerts` devuelve `{ items: [{ kind, booking_id, page_id }] }`, sin paginación. `page_id` es `null` si la reserva no está ubicada. La lectura autenticada filtra cada aviso por el permiso `read` en su contexto; una lista vacía no implica que no existan reservas fuera del alcance del usuario.

| `kind` | Cuándo se muestra |
|---|---|
| `pending_placement` | Desde que existe una reserva no cancelada sin página. No depende del cierre ni del estado del arte. |
| `missing_artwork` | En una reserva no cancelada que aún no tiene un archivo gráfico válido y aprobado, desde el cierre menos `artwork_alert_lead_minutes` y también tras el cierre mientras siga pendiente. Usa el cierre de la sección de la página asignada, o el del ejemplar si falta el desfase o la reserva sigue sin página. Sin cierre, no aparece este aviso. |

Una reserva propia o externa puede tener ambos avisos. Usar `booking_id` y `kind` como clave de la fila; mostrar los no ubicados en la lista de reservas y los ubicados en su página. Subir un archivo no basta para retirar `missing_artwork`: debe quedar aprobado y seguir siendo válido. Volver a consultar después de ubicar una reserva, cambiar o aprobar su arte, cambiar el cierre o la política, ante `booking.changed` o `page.changed` en el ámbito, y periódicamente mientras el planillo esté abierto. El API evalúa estas alertas al leerlas, por lo que el paso del tiempo puede cambiar la respuesta sin emitir un evento SSE.

### Ola 6 — F24 Conector de maquetación

El conector es la base común para cualquier herramienta de maquetación: primero el plugin de InDesign y después el maquetador web (F25). Usa el mismo modelo de cajas de F13; no hay un modelo de geometría propio del cliente. Todas las rutas cuelgan de `/issue-pages/{page_id}/layout`.

| Operación | Auth | Pág. | Uso en la UI |
|---|---|---|---|
| `GET /issue-pages/{page_id}/layout/content` | P(read) en la página | ✓ (dossiers) | Catálogo de material que se puede colocar: dossiers de la página y avisos aprobados ubicados en ella |
| `PUT /issue-pages/{page_id}/layout/placements` | P(edit_geometry) en la página y P(read) en los activos referidos | | Crear o actualizar varias cajas en una sola operación atómica, identificadas por `element_guid` |
| `PUT /issue-pages/{page_id}/layout/artifacts/{kind}` | P(edit_geometry) en la página | | Subir o reemplazar la vista previa (`kind=preview`) o el PDF final (`kind=pdf`) de la página (`multipart/form-data`, campo `file`) |
| `GET /issue-pages/{page_id}/layout/artifacts/{kind}` | P(read) en la página | | Descargar el último archivo de ese tipo |

#### Catálogo de la página

`PageContent`: `page_id`, `dossiers` (paginado con `limit` y `offset`, como en §3.4) y `approved_ads` (lista completa, sin paginar).

- `dossiers` (`DossierRef`: `id`, `name`, `slugline`): activos `dossier` de la marca y la **sección de la página**, cuyo ejemplar principal es el de la página o que están asignados a ese ejemplar. Excluye la papelera y se filtra por `listed`; abrir un dossier sigue exigiendo `read`. Orden por `id`.
- `approved_ads` (`ApprovedAdRef`: `booking_id`, `artwork_asset_id`, `major_version`, `minor_version`, `file_format`, `grid_col_start`, `grid_row_start`, `columns_width`, `modules_height`): reservas en estado `approved` ubicadas en esta página, cuyo arte el usuario puede leer (`read`) y cuya aprobación sigue vigente para la versión exacta del arte (F17). Un arte cambiado o sin aprobación válida no aparece; no se devuelve como error. Orden por `booking_id`.
- Es un catálogo de lo que se puede colocar, no una foto del layout: las cajas existentes se leen con F13 (`GET /issue-pages/{page_id}/placements`). Para mostrar el arte, descargar la rendition de esa versión con F16.

#### Sincronizar cajas

Cuerpo `PlacementSync`: `{"frames": [ ... ]}`, de 1 a 200 cajas; no admite otros campos. Cada caja es un `PlacementCreate` de F13 más `element_guid` **obligatorio** (de 1 a 200 caracteres, sin espacios al inicio ni al final). Ejemplo:

```json
{
  "frames": [
    { "element_guid": "u1a2b", "placement_type": "article_frame", "placed_asset_id": 42,
      "pos_left": 12, "pos_top": 30, "width": 120, "height": 80, "columns_count": 2 },
    { "element_guid": "u1a2c", "placement_type": "ad_slot", "ad_booking_id": 7,
      "pos_left": 12, "pos_top": 300, "width": 266, "height": 60 }
  ]
}
```

Respuesta: `PlacementRead[]` en el orden del cuerpo, con `overset_*` ya recalculados.

- **Identidad.** `element_guid` es el identificador estable de la caja en la herramienta y es único dentro de la página. Un `element_guid` nuevo crea la caja; uno existente la actualiza. Una caja existente no puede cambiar `placement_type`, `placed_asset_id` ni `ad_booking_id` (`409`): para cambiar el contenido, crear una caja con otro `element_guid`.
- **Lo omitido se conserva.** Las cajas que no vienen en el cuerpo no se borran (para quitar una, usar `DELETE /placements/{id}` de F13). En una caja existente, los campos omitidos conservan su valor; enviar `null` en forma explícita se valida como en `PATCH` de F13.
- **Atómico y reintentable.** Si una caja falla, no se aplica ninguna. Reenviar el mismo cuerpo deja el mismo resultado, así que ante un error de red se puede reintentar sin duplicar cajas.
- **Capacidad y desborde.** Las mismas reglas de F13: la `char_capacity` enviada manda, y el servidor recalcula `overset_chars` de todos los artículos afectados. Después de sincronizar, invalidar las cajas de la página y `fit` de los artículos colocados.
- No exige el check-out de los activos. Genera `placement.changed` (F19) y auditoría por caja, igual que F13.

| Código | Cuándo |
|---|---|
| `403` | Falta `edit_geometry` en la página o `read` en un activo referido (`placed_asset_id`, `layout_asset_id`, también el `layout_asset_id` de una caja existente) |
| `404` | La página no existe |
| `409` | Una caja existente cambiaría de tipo o de destino; la página ya tiene más de una caja con ese `element_guid` |
| `422` | `element_guid` repetido en el cuerpo; activo inexistente o de otra marca; reserva no ubicada en esta página; las validaciones de F13 (tipo, referencia, tamaño, posición, caja fuera de la página); `frames` vacío o con más de 200 cajas; campos desconocidos |

#### Vista previa y PDF de la página

`ArtifactRead`: `page_id`, `kind`, `media_type`, `size_bytes`.

| `kind` | Formatos aceptados | Validación |
|---|---|---|
| `preview` | JPEG, PNG o WebP | Se decodifica completa; se rechaza si está dañada o supera el límite de píxeles |
| `pdf` | PDF | Una sola página medible y sin cifrar |

- El formato se detecta por los bytes, no por el MIME ni la extensión. Tamaño máximo `UPLOAD_MAX_BYTES` (100 MiB por defecto).
- Cada subida guarda un archivo nuevo y reemplaza el que muestra la página; descargar devuelve siempre el último. No hay historial de versiones en esta ruta.
- El PDF se guarda tal cual: **no** se rasteriza, no se convierte ni se certifica para imprenta. Subir no cambia el estado de workflow de la página.
- Subir genera `page.changed` (F19) y la auditoría `UploadLayoutArtifact`. Tras subir, invalidar la vista previa y el PDF de esa página.
- **Descarga.** Devuelve los bytes con su tipo MIME y `Cache-Control: private, no-store`; el PDF llega como adjunto `page-{page_id}.pdf`. Como el token va en `Authorization`, pedir con `fetch` y mostrar con `URL.createObjectURL`, igual que en F16. Una página sin archivo de ese tipo responde `404`; mostrar un marcador vacío, no un error.

| Código | Cuándo |
|---|---|
| `403` | Falta `edit_geometry` (subir) o `read` (descargar) en la página |
| `404` | La página no existe o todavía no tiene archivo de ese tipo |
| `413` | El archivo supera `UPLOAD_MAX_BYTES` |
| `422` | Falta `file`; archivo vacío; `kind` distinto de `preview` o `pdf`; vista previa que no es JPEG, PNG o WebP, o no se puede decodificar; PDF con más de una página, cifrado o no medible |

### Ola 6 — F25 Maquetador web y PDF web

F25 cubre dos caminos de maquetación según `layout_engine` de la página (se asigna en el planillo, F06; por defecto `indesign`):

- **Maquetador web** (`layout_engine = web_canvas`): el editor de React guarda un borrador JSON de la página bajo una reserva de edición y coloca contenido en ella. Las rutas `/canvas` responden `409` en una página de otro motor.
- **Documento InDesign** (`layout_engine = indesign`): el plugin sube el `.indd` y sus vistas previas por página, guarda versiones, cambia de estado y entrega un PDF web por página. React no sube documentos InDesign, pero los **muestra**: estado de la página, versiones, vistas previas y PDF web.

La salida para imprenta sigue siendo manual (PostScript y Distiller) y el API no la genera. Quedan fuera por ahora el modo sin conexión, los saltos automáticos entre páginas y las variantes regionales.

#### Maquetador web: lienzo, reserva y plantilla

Prefijo `/issue-pages/{page_id}/layout`.

| Operación | Auth | Uso en la UI |
|---|---|---|
| `GET /canvas` | P(read) en la página | Abrir el lienzo: `CanvasRead` |
| `PUT /canvas/reservation` | P(edit_geometry) | Tomar o renovar la reserva de edición |
| `DELETE /canvas/reservation/{reservation_id}` | Titular de la reserva | Liberar la reserva (`204`); el borrador se conserva |
| `PUT /canvas` | P(edit_geometry), reserva y `revision` vigente | Guardar el borrador |
| `PUT /canvas/template` | P(edit_geometry), reserva y `revision` vigente | Iniciar un borrador vacío desde una plantilla |

`CanvasRead`: `page_id`, `width` y `height` (mm, los de la página), `template_id` (o `null`), `revision` y `web_canvas_state` (el objeto JSON del borrador).

- **Reserva.** Dura 30 minutos según el reloj de la base de datos. El titular la renueva con el mismo `PUT` y conserva el `reservation_id`; tomar una reserva nueva o una vencida de otro usuario genera un `reservation_id` nuevo. Si otro usuario tiene una reserva activa, la respuesta es `409`: mostrar la página en solo lectura. Renovar antes de que venza (por ejemplo, cada 10–15 minutos mientras el editor esté abierto) y liberar al cerrar. Solo exigen reserva el guardado, la plantilla y las cajas del lienzo; leer no.
- **`revision`.** Es un token de contenido: un hash de la página, sus medidas, la plantilla y el borrador. No es un contador, así que volver a un estado anterior idéntico devuelve el mismo token. Cada escritura envía la `revision` que el cliente leyó; si otra sesión guardó antes, la respuesta es `409`: volver a leer y resolver, nunca reintentar a ciegas. **No incluye las cajas** (`page_placements`), las versiones de los activos ni las aprobaciones de avisos: esos datos se leen por sus propias rutas.
- **Guardar.** Cuerpo `{"revision", "reservation_id", "web_canvas_state": {...}}`, sin otros campos. Sin `schema_version`, el API no valida la forma del JSON: es un objeto libre de hasta 1 MiB (serializado compacto) y sin caracteres NUL; si no cumple, `422`. Con `schema_version: 1` es el documento de página de M3 y se valida (ver "Mejora M3"). Un cuerpo idéntico al guardado no cambia nada. Un cambio real responde el `CanvasRead` nuevo, se audita y emite `page.changed`.
- **El borrador no es un modelo de contenido.** No copiar en `web_canvas_state` el texto de los artículos ni los datos de las imágenes: se vinculan por referencia con las cajas, y su contenido se lee con permisos propios.
- **Plantilla.** Cuerpo `{"revision", "reservation_id", "template_id"}`. La plantilla debe ser de la marca y de la sección de la página o de toda la marca (si no, `404`); además debe estar activa, ser `template_type = full_page` con `engine_type` `web_canvas` o `hybrid`, y caber en la retícula (si no, `422`). Solo inicia un borrador **vacío**: con contenido responde `409`, salvo que sea la misma plantilla sin cambios. Copia el esquema web de la plantilla y no toca las cajas.

#### Maquetador web: colocar y ajustar contenido

| Operación | Auth | Uso en la UI |
|---|---|---|
| `POST /canvas/placements` | P(edit_geometry), reserva, `revision`; P(read) en el activo | Colocar un artículo o una imagen (`201`) |
| `PATCH /canvas/placements/{placement_id}` | P(edit_geometry), reserva, `revision`; P(read) en el activo | Mover o redimensionar una caja editorial |
| `GET /canvas/linked-assets` | P(read) en la página y en cada activo | Refrescar las referencias y el desborde de lo colocado |
| `GET /canvas/ads` | P(read) en la página y en el arte | Avisos aprobados con su posición en mm |

- **Colocar.** Cuerpo: `revision`, `reservation_id`, `asset_id`, `element_guid` (hasta 200 caracteres, único en la página: si se repite, `409`), `pos_left` y `pos_top` (≥ 0), `width` y `height` (> 0, mm), `frame_order`, `columns_count` y `char_capacity` opcional. Solo admite activos `article` o `image` (otro tipo, `422`).
  - **Artículo:** se vincula sin cambiar su estado de workflow, cualquiera sea el estado.
  - **Imagen (activo `image`):** la primera colocación la hace avanzar en el workflow en la misma transacción. Para eso, su estado debe tener `advance_on_first_placement = true` (campo de estado de F05) y un `next_state_id` alcanzable con una transición hacia adelante, y el archivo ya debe estar subido. Además, el usuario necesita permiso para cambiar el estado y nadie más debe tener el activo bloqueado. Si alguna condición falla, la respuesta es `409` (`asset_locked` si lo tiene otro usuario) o `403`, y no se coloca nada. Una imagen ya colocada en otra caja responde `409`.
  - Emite `placement.changed` y, si la imagen avanza, `asset.state_changed`. Invalidar las cajas de la página, `linked-assets` y, para imágenes, el detalle y las bandejas del activo.
- **Ajustar una caja.** Cuerpo: `revision`, `reservation_id`, `updated_at` (el de la caja tal como se leyó, con zona horaria) y los campos que cambian: geometría, `content_dx`, `content_dy`, `scale_x`, `scale_y`, `char_capacity`. Si la caja cambió desde la lectura, `409`. Solo edita cajas de artículo o imagen con un activo colocado: los `ad_slot` están protegidos (`409`). No modifica el activo vinculado; el desborde se recalcula como en F13.
- **Contenido vinculado.** `GET /canvas/linked-assets` devuelve por caja `placement_id`, `asset_id`, `asset_type` (`article` o `image`), `major_version`, `minor_version` y `fit` (`char_capacity`, `overset_chars`; solo artículos, `null` en imágenes), ordenado por `frame_order` y luego `id`. Una caja cuyo activo el usuario no puede leer, o que está en la papelera, **se omite** sin error. El texto y la imagen se piden aparte, con los permisos del activo (F08, F16). Durante `IM_Cambio` o `IF_Cambio` el diagramador conserva `read` pero no `edit`: mostrar el recurso en solo lectura.
- **Avisos.** `GET /canvas/ads` devuelve `booking_id`, `artwork_asset_id`, `major_version`, `minor_version`, `file_format` y la posición en mm (`pos_left`, `pos_top`, `width`, `height`). Solo incluye avisos con arte legible y aprobación vigente cuyo rectángulo cabe en la página; los demás se omiten sin error. El diagramador no los edita: la gestión comercial sigue en F10 y F17.
- Los avisos y el contenido elegible también están en el catálogo de F24 (`GET /issue-pages/{page_id}/layout/content`).

#### Documento InDesign: versiones y estado de las páginas

| Operación | Auth | Uso |
|---|---|---|
| `POST /issues/{issue_id}/layout/documents` | P(edit_geometry) en cada página; P(edit) en el estado inicial de `layout` | El plugin registra la primera versión (`201`) |
| `POST /layout-documents/{asset_id}/saves` | Check-out del documento; P(edit) en su estado; P(edit_geometry) en cada página | El plugin guarda una versión nueva (`201`) y opcionalmente cambia el estado |

Ambas son `multipart/form-data` con `folios` (repetido, en el orden del documento), `source` (el `.indd`, verificado por su firma) y `previews` (una imagen por folio). El guardado admite además `target_state_id`, `comment` (hasta 255 caracteres) y `web_preset_available`. Respuesta `DocumentRead`: `asset_id`, `major_version`, `minor_version`, `state_id`, `page_ids` y `web_pdf_required`.

- **Ubicación.** El ejemplar elegido define marca y canal. Los folios deben coincidir con una página del planillo o con su doble página central; si no, `409` con `layout_folio_mismatch` y no se guarda nada. Los folios son los números de página (respetan `folio_start`), no el orden. Las páginas deben ser `layout_engine = indesign` y no tener otro documento.
- **Central.** Un documento contiene las dos páginas, pero cada página tiene su propia vista previa y su propio PDF web.
- **Estado.** Las páginas siguen el estado del documento en cada transición. Con `target_state_id`, el guardado cambia el estado primero, con los permisos y las transiciones de F12 (`409` con `invalid_transition`, `403`, `422` si el estado no existe). Al entrar en un estado con `is_output_trigger` (por ejemplo `PG_Terminada`) sin el preset `FilHiResWeb` cargado, la respuesta es `409` con `web_pdf_preset_missing` y no cambia nada. **El plugin debe enviar siempre `web_preset_available`**: si se omite, vale `true` y no se valida el preset.
- **El estado de la página no emite su propio evento.** Al cambiar el estado del documento llega `asset.state_changed`, no `page.changed`. En el planillo, refrescar el estado de las páginas también ante `asset.state_changed` del ámbito.

#### PDF web por página

Cada versión guardada en un estado de salida necesita un PDF web por página. Las rutas cuelgan de `/layout-documents/{asset_id}/versions/{major}/{minor}`.

| Operación | Auth | Uso |
|---|---|---|
| `PUT /pages/{page_id}/web-pdf` | P(edit_geometry) en la página | El plugin entrega el PDF (`multipart`, campo `file`) |
| `POST /pages/{page_id}/web-pdf/failure` | P(edit_geometry) en la página | El plugin informa que la exportación falló en InDesign |
| `GET /web-pdfs` | P(read) por página | Estado del PDF de cada página legible de esa versión |
| `GET /pages/{page_id}/web-pdf` | P(read) en la página | Descargar el PDF (`application/pdf`, adjunto) |

`GET /web-pdfs` devuelve por página `page_id`, `page_number`, `status`, `failure_code`, `failure_message` y `size_bytes`. Omite las páginas que el usuario no puede leer; si no puede leer ninguna, `403`.

| `status` | Qué significa | Qué muestra la UI |
|---|---|---|
| `ready` | El PDF fue aceptado | Descargar o ver |
| `failed` | La exportación falló o el PDF fue rechazado | Alerta con `failure_code` y `failure_message`, y la opción de reintentar desde InDesign |
| `pending` | Se espera el PDF de esa versión | "Generando PDF web" |
| `not_required` | La versión no se guardó en un estado de salida | Nada |

- **Validación.** El API revisa los bytes: una sola página, sin cifrar, solo RGB o escala de grises, sin pintura CMYK y con los flujos comprimidos legibles. Un PDF rechazado queda registrado como `failed` y la respuesta es `422` con su `code`: `web_pdf_invalid`, `web_pdf_page_count`, `web_pdf_unsupported` o `web_pdf_color_space`. Si supera 100 MiB la respuesta es `413` y no se registra nada.
- **Una versión, un PDF por página.** Un PDF aceptado no se reemplaza: entregarlo otra vez da `409` con `web_pdf_exists`. Una página fallida se puede reintentar en la misma versión. Una versión guardada en otro estado no admite PDF (`409` con `web_pdf_not_required`). Un cambio guardado crea una versión nueva, que espera su propio PDF: no mostrar el PDF de una versión anterior como si fuera el vigente.
- **Fallos visibles.** El fallo de exportación en InDesign (`code` en minúsculas, números y `_`, hasta 64 caracteres; `message` hasta 1000) se muestra igual que un rechazo. Ni la entrega ni el fallo emiten eventos SSE: mientras haya páginas en `pending`, volver a consultar `GET /web-pdfs` con un intervalo corto.

#### Archivos de maquetación

Las vistas previas, el `.indd` nativo y los PDF web son renditions del activo `layout` (F16) y se descargan con `GET /assets/{asset_id}/renditions/{rendition_id}/content`. Cada archivo sigue el permiso de **su página**: una vista previa o un PDF web exige `read` en su página, y el `.indd` exige `read` en todas las páginas que contiene. Listar las renditions (`GET /assets/{asset_id}/renditions`) exige, en cambio, `read` sobre el activo (brecha B6). Como en F16, pedir con `fetch` y mostrar con `URL.createObjectURL`.

| Código | Cuándo (F25) |
|---|---|
| `403` | Falta el permiso de la página o del activo; transición no permitida; ninguna página legible en `GET /web-pdfs` |
| `404` | Página, documento, versión, caja o plantilla inexistente; página que no pertenece al documento; sin PDF `ready` para descargar. Se responde antes que `403`, como en el resto del API |
| `409` | Página de otro motor; reserva de otro usuario o vencida; `revision` o `updated_at` desactualizados; borrador no vacío al aplicar una plantilla; `element_guid` repetido; condiciones de la primera colocación; `asset_locked`, `asset_not_checked_out`, `invalid_transition`, `layout_folio_mismatch`, `web_pdf_preset_missing`, `web_pdf_exists`, `web_pdf_not_required` |
| `413` | Archivo por encima de `UPLOAD_MAX_BYTES` o PDF web de más de 100 MiB |
| `422` | Cuerpo inválido o con campos desconocidos; borrador de más de 1 MiB o con NUL; plantilla incompatible; tipo de activo no admitido; `.indd` o vistas previas inválidos; PDF web rechazado (con su `code`) |

### Mejora M2 — Catálogo tipográfico por marca

Cada marca tiene sus fuentes, su paleta CMYK y sus estilos de párrafo por **rol editorial**. El cliente no aplica negritas ni cuerpos libres: pinta cada campo con el estilo de su rol y, si la página lo pide, ajusta cuerpo, interlineado, tracking o escala horizontal **dentro de los límites** (`bounds`) del estilo.

| Operación | Auth | Pág. | Uso en la UI |
|-----------|------|------|--------------|
| `GET /brands/{brand_id}/typography` | U | | Todo el catálogo de la marca en una respuesta: `fonts`, `colors`, `paragraph_styles` |
| `GET /brands/{brand_id}/fonts` · `GET /fonts/{font_id}` | U | | Fuentes con sus usos de licencia (`license_print`, `license_pdf_embedding`, `license_web`: `unknown`, `allowed`, `denied`) |
| `POST /brands/{brand_id}/fonts` · `PATCH/DELETE /fonts/{font_id}` | A | | ABM de fuentes; borrar una fuente usada por un estilo o una regla da `409` |
| `PUT /fonts/{font_id}/file` (multipart `file`) · `DELETE /fonts/{font_id}/file` | A | | Subir o quitar el archivo de la fuente; sus bytes deben corresponder a `file_format` (`422`); más de 20 MiB da `413` |
| `GET /fonts/{font_id}/web-url` | U | | URL firmada para `@font-face`, válida una hora (`url`, `expires_at`) |
| `GET /brands/{brand_id}/colors` · `GET /colors/{color_id}` | U | | Paleta CMYK (porcentajes `c`, `m`, `y`, `k`) |
| `POST /brands/{brand_id}/colors` · `PATCH/DELETE /colors/{color_id}` | A | | ABM de colores; borrar uno en uso da `409` |
| `GET /brands/{brand_id}/paragraph-styles?role` · `GET /paragraph-styles/{style_id}` | U | | Estilos por rol y variante |
| `POST /brands/{brand_id}/paragraph-styles` · `PATCH/DELETE /paragraph-styles/{style_id}` | A | | ABM de estilos |
| `POST /brands/{brand_id}/typography/import` | A | | Importar un borrador revisado extraído de un IDML |

- **Roles.** `kicker`, `headline`, `standfirst`, `body_first`, `body`, `subhead`, `byline`, `caption`, `photo_credit`, `highlight`, `pull_quote`, `box_title`, `box_text`, `box_bullet`, `table`, `section_label`, `folio`. Un rol puede tener varias variantes (`variant`), por ejemplo el titular principal y el secundario; el par rol y variante es único por marca (`409`).
- **Valores y límites.** Cuerpos, interlineado, sangrías y espacios en puntos; `tracking` en milésimas de em; `horizontal_scale` en %; `leading_pt: null` es interlineado automático. `bounds` admite `size_pt`, `leading_pt`, `tracking` y `horizontal_scale`, cada uno con `min` y `max`; el valor nominal debe quedar dentro (`422`, también en un `PATCH` que mueva solo uno de los dos).
- **Reglas automáticas.** Hasta 10 por estilo, equivalentes a los estilos anidados y GREP de InDesign: `first_words` (`count`), `through_delimiter` (`delimiter`) y `grep` (`pattern`, expresión regular). Cada regla fija al menos uno de `font_id`, `color_id` o `capitalization`. Las fuentes y colores que use un estilo o una regla deben ser de su marca (`422`).
- **Fuentes web.** El navegador pide las fuentes de `@font-face` sin cabecera `Authorization`, por eso se usa la URL firmada. Solo se emite, y solo sirve, mientras `license_web` es `allowed`: si se revoca, también las URL ya emitidas responden `403`. Una fuente sin archivo da `404` y una Type 1 da `422`, porque los navegadores no la cargan. Pedir una URL nueva antes de `expires_at`.
- **Importación.** El borrador lo genera `python -m publish_api.typography.idml_seed <plantilla.idml>` (marcas con estilos, como República y El Popular) o `... --pages <página.idml>...` (marcas que formatean a mano, como Líbero). El diseñador revisa los roles; los estilos sin rol se omiten y se informan en `skipped`. La importación es todo o nada: un estilo inválido da `422` con su nombre y no se guarda nada. Crea las fuentes y colores que falten, conserva los existentes con sus licencias y actualiza los estilos por rol y variante.

### Mejora M3 — Documento de página componible y plantillas modulares

El borrador del lienzo puede describir la página completa sin INDD. Cada dato tiene un solo dueño: las cajas con activo (artículo, imagen, aviso) siguen siendo **cajas** (`page_placements`, con su geometría y `frame_order`); el borrador v1 guarda el resto y nombra las cajas por `id`.

| Operación | Auth | Uso en la UI |
|---|---|---|
| `PUT /issue-pages/{id}/layout/canvas` con `schema_version: 1` | P(edit_geometry), reserva y `revision` | Guardar el documento de página validado |
| `GET /issue-pages/{id}/layout/document` | P(read) | Leer la página completa en orden z, con problemas detectados |
| `PUT /issue-pages/{id}/layout/canvas/template` | P(edit_geometry), reserva y `revision` | Aplicar una plantilla modular (mismo endpoint de F25) |
| `POST /issue-pages/{id}/layout/canvas/placements` con `slot_id` | Como colocar | Llenar un hueco de la plantilla con un artículo o una imagen |

- **Documento v1** (`web_canvas_state`): `schema_version: 1`; `frames` (`id`, `type` `rule`/`box`/`pull_quote`/`folio`, `left`, `top`, `width`, `height` en mm, `z`, `excludes_text` —por defecto verdadero en `box` y `pull_quote`—, `properties` libres); `exclusions` (regiones que el texto evita, sin marco visible); `slots` (huecos de plantilla, ver abajo); `chains` (listas de ids de cajas de artículo en orden de lectura); `editor` (estado libre del cliente). Los ids de `frames`, `exclusions` y `slots` son únicos. Rechazos (`422`, con el motivo): versión desconocida, campo desconocido, marco fuera de la página, id repetido, una cadena vacía o que nombra una caja de otra página, una caja que no es de artículo, cajas de artículos distintos, una caja repetida (ciclo) o un artículo que no está asignado al ejemplar de la página. Un borrador sin `schema_version` sigue siendo libre.
- **Campos de composición de una caja** (F13 y lienzo): `gutter_mm` (`null` = medianil de la retícula), `article_field` (bloque del artículo que recibe), `pinned_major_version` y `pinned_minor_version` (los dos o ninguno; versión actual o una del historial; sin fijar, la caja sigue la versión vigente), `style_role` y `style_variant` (estilo de M2; variante `default` si se omite). `article_field` y el estilo solo van en cajas de artículo. Con un estilo, `style_overrides` solo admite `size_pt`, `leading_pt`, `tracking` y `horizontal_scale`, cada uno con límites en el estilo y dentro de ellos (`422` si no). Sin estilo, `style_overrides` sigue libre (plugin de InDesign).
- **Leer la página.** `GET .../layout/document` devuelve formato y `revision` del borrador, `schema_version` (`0` para un borrador libre), `frames`, `exclusions`, `chains`, `editor`, las cajas con `content_version` (`major`, `minor`, `pinned`), `z_order` (`kind` `placement` o `frame`, `id`, `z`; a igual z, primero las cajas) y `problems` (`placement_outside_page`, `asset_outside_issue`, `off_grid` para cajas que no son filetes y para `box`/`pull_quote`). Los problemas informan, no bloquean: el plugin también es dueño de las cajas.
- **Plantillas modulares.** Una plantilla con `web_schema` v1 se valida al crearla o modificarla contra el formato de página de la retícula de la marca y no admite `chains`; al aplicarla se valida otra vez contra la página. `slots` define huecos: `id`, `kind` `text` o `image`, geometría, `z`, `columns_count` y, solo en `text`, `gutter_mm`, `article_field`, `style_role`, `style_variant`.
- **Llenar un hueco.** `POST .../canvas/placements` con `slot_id` y sin geometría ni campos de composición (si se envían, `422`): la caja toma los del hueco, `z` pasa a `frame_order`, y el hueco sale del borrador en la misma transacción (se audita `layout.canvas.fill_slot`). Un hueco `text` recibe un artículo y uno `image` una imagen (`422` si no); un `slot_id` inexistente da `404`. **La `revision` del borrador cambia**: volver a leerla. Sin `slot_id`, `width` y `height` siguen siendo obligatorios.
- **Segmentador.** El servidor reparte el texto de una caja entre sus columnas internas descontando los marcos que excluyen texto y las `exclusions`; lo usa la composición de M4.

### Mejora M4 — Servicio de composición: copyfit real y preview

El servidor compone el texto con el motor de imprenta, los estilos de M2 y los archivos de fuente de la marca. El redactor ve cuántas líneas le sobran o le faltan mientras escribe, y el maquetador ve la página como saldrá impresa.

| Operación | Auth | Uso en la UI |
|---|---|---|
| `POST /compose/fit` | P(read) en el artículo | Copyfit por campo, del borrador sin guardar o de la versión guardada |
| `POST /compose/preview` | P(read) en el artículo | PNG de una caja de artículo con su texto, para el redactor |
| `GET /issue-pages/{id}/preview?ppi` | P(read) en la página | PNG de la página compuesta, para el maquetador |
| `GET /assets/{id}/fit` | P(read) | Igual que en F13, más `method` |

- **Copyfit.** Cuerpo: `asset_id` y, opcional, `content_blocks` (el borrador, con el mismo esquema que al guardar; `422` si no es válido). Las cajas de artículo se agrupan por `article_field` en orden de lectura (una caja sin campo recibe todo el artículo). Cada campo devuelve `field`, `placement_ids`, `method`, `reason`, `char_count`, `char_capacity` (estimación), `overflow_chars`, `status` (`fits`, `overset`, `short`), `lines_used`, `lines_available`, `delta_lines` (ΔL: usadas menos disponibles; positivo es desborde) y `warnings`. La respuesta incluye `source` (`draft` o `saved`) y `elapsed_ms`. Sin borrador se compone la versión que fijan las cajas o, si no fijan ninguna, la vigente.
- **Motor o estimación.** Un campo usa el motor (`method: "engine"`) cuando todas sus cajas nombran el mismo estilo, la fuente del estilo tiene archivo y `license_print` no es `denied`. Si no, conserva la estimación de F13 (`method: "estimated"`, líneas en `null`) y `reason` explica el motivo. Una licencia `unknown` compone y agrega un aviso en `warnings`. También se avisan la escala horizontal, las versalitas y la justificación forzada, que todavía no se aplican al medir.
- **Llamadas.** Llamar al copyfit con antirrebote mientras se escribe (el objetivo es menos de 300 ms por artículo). `GET /assets/{id}/fit` conserva sus campos; con `method: "engine"`, `status` sale del texto compuesto y se agregan `overflow_chars` y `delta_lines`, mientras `char_capacity` y `difference` siguen siendo la estimación.
- **Preview de caja.** `POST /compose/preview` con `asset_id`, `placement_id`, `content_blocks` opcional y `ppi` (36 a 200, por defecto 96). Muestra exactamente las líneas que mide el copyfit. Da `404` si la caja no es del artículo y `422` con el motivo si el motor no puede componerla. No se guarda en caché.
- **Preview de página.** Solo en páginas del lienzo web (`409` en otras). Dibuja la página en orden z. Los artículos que el usuario puede leer y que el motor puede componer muestran su texto. Las imágenes, los avisos, el texto que el usuario no puede leer y el que el motor no compone aparecen como cajas grises en esta preview. La salida de imprenta de M5 sí incorpora las imágenes y los avisos preparados para impresión. Los filetes son negros, los recuadros y destacados llevan contorno y los folios todavía no se dibujan. La imagen se guarda por un hash de sus insumos y se envía con `ETag`; enviar `If-None-Match` para recibir `304` si no cambió.
- **Errores.** Las previews responden `503` si el servidor no tiene Ghostscript.

### Mejora M5 — Salida de imprenta del maquetador web

Al entrar en un estado de salida, la API encola un intento numerado para la página `web_canvas`. Consultar la lista y habilitar la descarga del PDF solo si `available` es `true`. Esta salida de imprenta es distinta de la preview de M4 y del PDF web que entrega InDesign.

| Operación | Auth | Uso en la UI |
|---|---|---|
| `POST /issue-pages/{id}/layout/state` | P(change_state_forward o change_state_backward) en el estado actual | Mover la página. `200` con `PageRead` y su `state_id` final |
| `GET /issue-pages/{id}/layout/print-outputs` | P(read) en la página | Listar los intentos (`200`), del más nuevo al más antiguo |
| `GET /issue-pages/{id}/layout/print-outputs/{output_id}/pdf` | P(read) en la página | Descargar el PDF de imprenta (`200`, `application/pdf`) |
| `GET /issue-pages/{id}/layout/print-outputs/{output_id}/separations/{ink}` | P(read) en la página | Ver la separación `c`, `m`, `y` o `k` (`200`, `image/png`) |
| `POST /issue-pages/{id}/layout/print-outputs/retry` | P(edit_geometry) en la página | Encolar un intento nuevo, sin cuerpo (`201`, salida `pending`) |

#### Ciclo de vida de la página

Se reutiliza el workflow `layout` efectivo del ejemplar: su configuración propia o, si no la reemplaza, la de su marca. Si la página aún no tiene estado, el movimiento parte del estado inicial. Enviar un objeto JSON: `{}` avanza a `next_state_id`; `{"state_id": 17, "comment": "Página revisada"}` solicita un destino explícito. `state_id` es un entero positivo (omitirlo o enviar `null` para avanzar); `comment` es opcional y admite hasta 255 caracteres. El permiso depende de la dirección de la transición en el ámbito de la página y su estado actual. La API sigue `auto_send_to_next` sin volver a entrar en un estado ya visitado en la solicitud; si pasa por uno o más estados con `is_output_trigger`, encola una sola salida.

| Estado | Caso | `detail` |
|---|---|---|
| `403` | Falta el permiso aplicable | `Missing permission: {permission}.` |
| `409` | No hay siguiente estado o la transición no existe. El problema incluye `code: "invalid_transition"`, `from_state_id` y `to_state_id` (`null` si no hay siguiente) | `State {from_state_id} has no next state.` o `Page {id} cannot move from state {from_state_id} to state {to_state_id}.` |
| `409` | Página InDesign o reserva activa de otro editor | `An InDesign page takes its state from its layout document.` o `Another editor has reserved this web canvas.` |
| `422` | El destino no existe o no pertenece al workflow efectivo `layout`; tampoco se puede iniciar si no hay estados `layout` definidos | `Workflow state {state_id} not found.`, `State {state_id} is not a state of this brand and issue level for asset type 'layout'.` o `No workflow states are defined for asset type 'layout'.` |

Un cuerpo inválido también da `422` (§3.3); una página inexistente da `404`.

#### Salidas, descargas y reintento

Cada salida incluye `id` (usar como `output_id`), `output_number` (número del intento dentro de la página), `page_number` (folio), `state_id` (estado que disparó la salida; puede ser `null`), `status`, `available`, `stale`, `report`, `separations`, `failure_code`, `failure_detail`, `created_at` y `completed_at` (`null` mientras no se complete). `report` es `null` sin informe; cuando hay preflight, incluye `profile: "FilmHiRes"`, `status` y `findings`.

| `status` | Resultado |
|---|---|
| `pending` | Intento pendiente de completar |
| `ready` | Preflight `conformant`; `available` es `true` solo si `stale` es `false` |
| `rejected` | Preflight `rejected` o `incomplete`; conservar el informe visible, sin descarga de PDF |
| `failed` | Fallo de generación; consultar `failure_code` y `failure_detail` |

- **PDF.** `409` con `This print output is stale.` si está obsoleto, o `This print output is not ready.` si no está listo para descargar. Si la salida no existe o corresponde a otra página, ambas descargas devuelven `404` (`Print output not found on this page.`).
- **Separaciones.** `separations` enumera las tintas guardadas; es `[]` si no se generaron. Los PNG en escala de grises muestran mayor cobertura cuanto más oscuro es el píxel. Pueden consultarse aunque la salida esté rechazada u obsoleta. Una tinta válida no guardada (por ejemplo, si se omitió la medición de tinta) da `404` con `This print output has no such separation.`; un valor fuera de `c`, `m`, `y`, `k` da `422`.
- **Reintento.** Crea el siguiente `output_number` con el folio, el estado y la revisión del lienzo actuales. Devuelve `409` si la página no usa el lienzo web (`This page does not use the web canvas layout engine.`), no está en un estado de salida (`The page is not in a print output trigger state.`) o ya tiene un intento `pending` no obsoleto (`This page already has a pending print output.`). Una salida `pending` obsoleta no impide reintentar.

#### Insumos y aviso de obsolescencia

- **Imágenes.** `content_dx` y `content_dy` son el desplazamiento en mm de la esquina superior izquierda de la imagen respecto de la esquina superior izquierda del marco. `scale_x` y `scale_y` son fracciones del tamaño nativo por eje (píxeles divididos por los ppi de los metadatos; se usan 72 ppi cuando faltan o no son válidos). Por ejemplo, `scale_x: 0.5` coloca la imagen a la mitad de su ancho nativo. Se recorta al marco y a la página. El original debe incluir un perfil ICC de origen: sin él, la salida falla con `failure_code: "conversion_failed"` y `failure_detail: "Image placement {placement_id}: A source ICC profile is required."`.
- **Avisos.** La aprobación conserva el archivo original y encola la preparación de una rendición `print` de la misma versión. El PDF se normaliza a CMYK, con fuentes incrustadas y negro puro, y se inspecciona; un TIFF se convierte en JPEG CMYK al tamaño objetivo de la reserva y se coloca llenando el marco. Si la preparación falla, la aprobación sigue vigente, pero el arte no es imprimible. Si una página usa un aviso sin rendición utilizable, la salida queda `failed` con `failure_code: "ad_not_printable"` y `failure_detail` indica el motivo (`Booking {booking_id} is not printable: {reason}`).
- **Obsolescencia.** Un cambio de contenido de un insumo (`asset.content_changed`) puede marcar salidas de la página como `stale: true` sin cambiar su `status`. El SSE se filtra por `read` en el ámbito notificado de la página. Al recibirlo, volver a consultar toda la lista: `output_ids` puede omitirse cuando hay más de 350 salidas afectadas.

```text
event: print_output.stale
data: {"brand_id":1,"issue_id":4,"page_id":12,"output_ids":[31,32]}
```

## 6. Brechas del API para el cliente

Se detectaron al preparar este contrato. Ninguna impide empezar C0, y todas tienen un rodeo temporal; conviene cerrarlas antes de la etapa indicada.

| # | Brecha | Impacto en el cliente | Propuesta | Antes de | Estado |
|---|--------|-----------------------|-----------|----------|--------|
| B1 | El API no configura CORS | El navegador bloquea el API desde otro origen | `CORSMiddleware` con orígenes desde `Settings` (`CORS_ORIGINS`); en desarrollo, proxy de Vite | Despliegue fuera de `localhost` | **Resuelta**: `CORS_ORIGINS` (lista JSON, por defecto `["http://localhost:5173"]`), sin credenciales |
| B2 | El OpenAPI solo declara `422`; faltan `401/403/404/409` | Los tipos generados no describen los errores | Declarar `responses` con un esquema `Problem` común en los routers | C1 | **Resuelta**: cada operación declara sus `401/403/404/409/422` con el esquema `Problem` (`application/problem+json`); el `HTTPValidationError` de FastAPI ya no se publica |
| B3 | `UserRead` (`GET /users/me`) no incluye `is_system_admin` | El cliente lee el claim `adm` del JWT para mostrar la administración | Agregar `is_system_admin` (y opcionalmente los ids de grupos) a la respuesta de `/users/me` | C1 | Pendiente |
| B4 | `operationId` autogenerados por FastAPI (por ejemplo `login_auth_login_post`) | Nombres de funciones y hooks generados poco legibles | `generate_unique_id_function` que use `tag_nombre` (por ejemplo `auth_login`) | C0 | **Resuelta**: el `operationId` es el nombre de la función del endpoint (`login`, `list_users`), único en todo el API |
| B5 | `GET /users` y `GET /groups` son solo para administradores | Un editor no puede elegir a quién rutear una tarea (`POST /assets/{id}/tasks`) | Endpoint de lectura acotado (por ejemplo `GET /routing-targets?brand_id`) con usuarios activos y grupos con `is_routable` | C3 | Pendiente |
| B6 | `GET /assets/{id}/renditions` de un documento `layout` exige `read` sobre el activo, mientras que cada archivo sigue el permiso de su página | Un lector de una sola página puede descargar su vista previa, pero no listarla | Listar por página, igual que la descarga | Maquetación web (C7) | Pendiente |
| B7 | Ni la entrega o el fallo de un PDF web ni el cambio de estado de las páginas que sigue al documento emiten un evento propio | La UI tiene que volver a consultar `GET /web-pdfs` y escuchar `asset.state_changed` para el planillo | Emitir `page.changed` al sincronizar el estado y al registrar un PDF web | C7 | Pendiente |
| B8 | Salir del estado final no invalida el PDF web de la versión guardada en ese estado | Si el estado cambia sin un guardado nuevo, la última versión sigue mostrando `ready` | Mostrar el PDF solo si el documento sigue en el estado de salida, o que el API lo marque al salir | C7 | Pendiente |

---

## 7. Plan de implementación del cliente

Cada etapa del cliente se apoya en capacidades ya cerradas del API; no hace falta esperar al resto de la Ola 5 para implementar F20. Las etapas se implementan con ODD, con tests y docs en el mismo commit que el comportamiento.

| Etapa | Ola del API | Entregable | Terminado cuando |
|-------|-------------|------------|------------------|
| **C0 Fundaciones** | Ola 0 | Proyecto Vite + TS strict, estructura del §2, generación del cliente (`api:generate`), `client.ts` con Bearer, `problem.ts`, TanStack Query/Router, Mantine con el tema claro/oscuro de `docs/diseno_cliente_web.md` §13, MSW, Vitest, Playwright, ESLint/Prettier, CI con `tsc`, lint y tests | `npm run build` y la suite pasan; `/health` se muestra en la UI |
| **C1 Identidad y estructura** | Ola 1 | Login, logout, refresh single-flight y multi-pestaña; guards por sesión y `adm`; perfil y preferencias; ABM de usuarios y grupos; marcas, canales, ejemplares (con actual y clonar) y secciones; consulta de auditoría | Un token vencido se renueva sin que el usuario lo note; dos refresh simultáneos no cierran la sesión; un no administrador no ve la administración y un `403` se muestra bien |
| **C2 Workflow y planillo** | Ola 2 | Estados y transiciones por tipo de activo, reglas de ruteo, deadlines por sección; plantillas; **planillo visual** con generar, reordenar por drag & drop, insertar y quitar pliegos, asignar sección y folios, dobles páginas; definiciones de propiedades personalizadas | Reordenar envía todos los ids y la vista usa la respuesta; `409`/`422` del planillo se muestran sin perder el estado |
| **C3 Activos, permisos y avisos** | Ola 3 | Listado y detalle de activos; editor estructurado de artículo por bloques; formulario de `metadata` desde las propiedades; historial, diff y restaurar; dossiers con miembros y tareas; perfiles, autorizaciones y admins de marca; permisos efectivos en la UI; reservas con ubicación en la grilla de la página y área útil | Las acciones de un activo respetan los permisos efectivos; un solapamiento de reserva muestra el `409`; restaurar crea una versión nueva visible en el historial |
| **C4 Operación editorial** | Ola 4 (F11–F19) | Edición con bloqueo, estados, cajas y ajuste, notas, papelera, renditions, arte publicitario, búsqueda guardada y vistas en vivo | Dos sesiones ven el cambio de estado sin recargar; una reconexión recupera la vista actual. Las búsquedas compartidas nunca muestran activos no visibles para quien las ejecuta. |
| **C5 Plazos y alertas** | Ola 5 (solo F20) | Primero cierre y política de marca; luego plazos y alertas de producción en activos y páginas; por último avisos comerciales en el planillo | Al cambiar el cierre se muestran los plazos actualizados del API y se conservan los manuales. El aviso preventivo escala sin duplicarse; una reserva sin página se muestra de inmediato. Subir arte sin aprobar no retira el aviso correspondiente; aprobar el arte vigente y válido sí. |
| **C6 Conector de maquetación** | Ola 6 (F24) | Panel de página con el catálogo de dossiers y avisos aprobados; sincronización de cajas por `element_guid`; subida y visualización de la vista previa y del PDF de la página. Es la base del maquetador web, que llega con F25 | Reenviar una sincronización no duplica cajas; un error en una caja no aplica ninguna; un aviso con el arte cambiado desaparece del catálogo; una página sin vista previa muestra un marcador, no un error |
| **C7 Maquetador web y PDF web** | Ola 6 (F25) | Editor de lienzo para páginas `web_canvas`: reserva con renovación, borrador con `revision`, plantilla inicial, colocar y ajustar artículos e imágenes, contenido vinculado con desborde y avisos aprobados. Para páginas InDesign: estado, versiones, vistas previas por página y estado del PDF web con su descarga | Una segunda sesión ve la página en solo lectura mientras la primera tiene la reserva; un `409` por `revision` obliga a releer sin perder lo editado; un recurso en `IM_Cambio` se ve pero no se edita; un PDF `failed` muestra su motivo y uno de una versión anterior no se presenta como vigente |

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
