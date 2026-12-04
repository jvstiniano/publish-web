# Contrato del módulo Redacción — Cliente web (rol InCopy)

**Estado:** propuesta para discusión (no aprobada). **Fecha:** 2026-12-02.
**Alcance:** espacio de trabajo **Redacción** de `publish-web` sobre la API con las mejoras M2–M5
(`docs/propuesta_plan_mejora_api.md`).
**Relación con otros documentos:** complementa `docs/contrato_cliente_web.md`, que sigue siendo la referencia de
autenticación, errores (§3.3), permisos (§4), eventos en vivo y estilo visual (`docs/diseno_cliente_web.md`).
**El OpenAPI es la fuente de verdad de rutas y DTOs.** Este documento solo describe lo que el OpenAPI no dice: el
flujo, las reglas que la UI debe respetar y las brechas de la API.

---

## 1. Propósito

Un redactor que trabajó años con InCopy debe poder **ubicar su nota, abrirla y escribir** sin capacitación. El
módulo es un espacio de trabajo a pantalla completa sobre **un artículo**, no una pantalla de administración.

**Usuarios:** redactores, editores de sección, correctores y jefes de cierre.

**Fuera de alcance:** maquetar (módulo Maquetación), gestionar todos los objetos del ejemplar (Gestor de contenido,
evolución futura de `/assets`), coedición simultánea del mismo artículo (decisión D3), asistencia con IA (M6).

## 2. Lugar en el cliente

| Lugar | Ruta | Rol |
|---|---|---|
| Gestor de contenido | `/assets` (sin cambios en este contrato) | Buscar cualquier objeto; abre artículos en Redacción |
| Planillo | `/flatplan` | Organizar el ejemplar; desde una página se puede abrir un artículo colocado |
| **Redacción: bandeja** | `/redaccion` | Mis artículos y los de mi sección |
| **Redacción: editor** | `/redaccion/articulos/$assetId` | Espacio de trabajo a pantalla completa |
| Maquetación | (punto 3) | Rol InDesign |

- Código en `src/features/redaccion/`. Comparte solo `src/shared/` (cliente de la API, sesión, contexto de marca y
  ejemplar, permisos, eventos en vivo, i18n, tema). **No importa código de `features/assets`**: si algo se
  reutiliza, se mueve antes a `shared/`.
- El editor se carga de forma diferida (*lazy route*): quien no entra en Redacción no descarga TipTap.
- Cualquier lugar que muestre un artículo ofrece **«Abrir en Redacción»** (doble clic o `Enter`), igual que abrir
  un artículo en InCopy desde el navegador de activos.

## 3. Equivalencias con InCopy

Se imitan conceptos, nombres de paneles y gestos; no el aspecto visual de Adobe.

| En InCopy | En Redacción | Sostén en la API |
|---|---|---|
| Abrir artículo desde el panel de asignaciones | Bandeja «Mis artículos» | `GET /search/assets?inbox=mine&asset_type=article` |
| *Check Out* / *Check In* | **Reservar** / **Devolver** | `POST /assets/{id}/checkout`, `/heartbeat`, `/checkin` |
| Vista Artículo / Maqueta | Dos vistas con pestañas (sin Galera, ver §4.6) | `POST /compose/fit`, `POST /compose/preview` |
| Barra de ajuste de texto (líneas, palabras, desborde) | **Barra de ajuste** siempre visible | `POST /compose/fit` |
| Estilos de párrafo | Estilos por campo con los nombres del catálogo de la marca | `GET /brands/{brand_id}/typography` |
| Control de cambios | Panel **Cambios** | Marcas `insertion` / `deletion` en `content_blocks` |
| Notas | Panel **Notas** | `/annotations` |
| Guardar versión / historial | Panel **Historial** | `/assets/{id}/versions`, `/diff`, `/restore` |
| Enviar al siguiente estado | Menú **Enviar a…** | `POST /assets/{id}/state` |

## 4. Flujos y reglas

### 4.1 Bandeja

- Pestañas: **Mis artículos** (`GET /search/assets?inbox=mine&asset_type=article`), **Mi grupo**
  (`inbox=my_group`) y **Sección** (`GET /assets?asset_type=article&section_id=…`). Siempre dentro de la marca y el
  ejemplar del contexto.
- Columnas: título, sección, páginas (`placed_page_range`), estado, reservado por, líneas ± (ajuste), vencimiento.
- La columna de ajuste se consulta solo para las filas visibles (`GET /assets/{id}/fit`), sin bloquear la tabla.
- Búsqueda por texto con `q`. Paginación `limit`/`offset` del contrato general.
- Doble clic o `Enter` abre el editor.

### 4.2 Abrir y reservar

1. `GET /assets/{id}` (requiere `read`). El editor abre **en solo lectura**, con la reserva visible arriba:
   - libre → botón **Reservar**;
   - reservado por mí en otra sesión → **Continuar aquí**;
   - reservado por otro → nombre y vencimiento, sin edición.
2. **Reserva implícita:** el primer intento de escribir en un artículo libre ejecuta `POST /assets/{id}/checkout`
   con `app_name: "publish-web/redaccion"`. Si la API responde `409`, el texto no cambia y se muestra quién lo tiene.
3. Mientras el editor esté abierto y reservado: `POST /assets/{id}/heartbeat` cada **5 minutos** (vencimiento por
   defecto: 30 minutos). Si el heartbeat falla con `409`, el editor pasa a solo lectura **sin perder el texto
   local** y ofrece copiarlo.
4. **Devolver** guarda los cambios pendientes y luego llama `POST /assets/{id}/checkin`. Cerrar la pestaña con la
   reserva activa muestra el aviso del navegador.
5. Liberar la reserva de otro (`POST /assets/{id}/abort-checkout`) solo aparece para administradores del sistema o
   de la marca, con confirmación.
6. **Mismo artículo en dos pestañas:** la reserva es por usuario, así que la API no distingue dos pestañas del mismo
   usuario. El cliente lo resuelve con `BroadcastChannel`: solo una pestaña puede editar; las otras quedan en solo
   lectura.

### 4.3 Edición

- El editor muestra los campos del artículo como secciones apiladas, en este orden: `kicker`, `headline`,
  `standfirst`, `byline`, `body`, `highlights`, `captions`. Cada campo es un `doc` TipTap independiente.
- Esquema permitido (lo valida la API; contenido inválido → `422`): `paragraph`, `text`, `hardBreak`; `heading`
  nivel 2 (intertítulo) **solo en `body`**. Sin negritas, cursivas ni enlaces: los estilos de carácter salen del
  catálogo de la marca.
- El intertítulo lo decide el redactor: botón **Intertítulo** y atajo en el cuerpo.
- Tipografía en pantalla: cada campo usa el estilo de párrafo del catálogo para su rol (ver §4.8). Es una
  aproximación visual; **la medida válida es la de la barra de ajuste**, que calcula el servidor.

### 4.4 Guardado

- `PATCH /assets/{id}` reemplaza **todo** `content_blocks` y requiere reserva propia (sin ella: `409
  asset_not_checked_out` o `asset_locked`).
- Hay dos tipos de guardado (decisión R-D1):

  | Tipo | Cuándo | Efecto |
  |---|---|---|
  | **Guardado del usuario** | `Ctrl+S`, **Devolver**, cambio de estado | `PATCH /assets/{id}`: crea una **versión menor** si el texto cambió. Los demás usuarios ven ese texto. |
  | **Autoguardado** | Cada **2 minutos**, solo si hay cambios desde el último guardado o autoguardado | Guarda una copia en el navegador (`IndexedDB`, por artículo y usuario). **No llama a la API** ni crea versión. Sirve para recuperar el texto si se cierra el navegador o se cae la sesión. |

- Si no hubo cambios, no se guarda nada. Además, la API ya ignora un `PATCH` sin cambios: no crea versión ni emite
  evento.
- Al abrir un artículo con una copia local más reciente que la última versión, el editor ofrece **Recuperar** o
  **Descartar**.
- La copia local se elimina al guardar con versión o al **Devolver**.
- Límite aceptado: la copia solo se recupera en el mismo equipo y navegador. Cubre el caso común (cierre accidental,
  caída de la sesión o de la red) sin agregar nada a la API.
- Indicador permanente: «Guardado», «Cambios sin guardar», «Borrador guardado hh:mm» o «Error al guardar» con
  reintento.
- Si un guardado falla, el texto local se conserva y no se descarta en ningún caso.

### 4.5 Barra de ajuste

- Llama `POST /compose/fit` con `{asset_id, content_blocks}` (borrador sin guardar) tras **400 ms** sin escribir.
  Cancela la petición anterior (`AbortController`) e ignora respuestas que lleguen fuera de orden.
- Muestra por campo colocado: líneas usadas / disponibles y **ΔL** (`delta_lines`: positivo = sobra texto, negativo
  = falta), además de caracteres en desborde (`overflow_chars`).
- Colores según `status`: `fits` neutro, `overset` peligro, `short` advertencia.
- Si `method` es `estimated`, las líneas llegan en `null`: se muestra «capacidad estimada» con caracteres en lugar de
  líneas, y el motivo (`reason`).
- Si el artículo no está colocado (`fields` vacío), la barra muestra **«Sin ubicar»** y el conteo de caracteres y
  palabras local.
- El tiempo objetivo de la API es < 300 ms, sin garantía. La barra indica «calculando…» sin bloquear la escritura.

### 4.6 Vistas

| Vista | Qué muestra | Fuente |
|---|---|---|
| **Artículo** (por defecto) | Texto por campos, tipografía aproximada | Editor local |
| **Maqueta** | Cada caja del artículo compuesta por el motor, con el borrador actual: las líneas y el corte son los reales | `POST /compose/preview` `{asset_id, placement_id, content_blocks, ppi}` → PNG |

- **Sin vista Galera.** Su valor en InCopy son los números de línea reales y la marca de desborde, y la API no
  devuelve dónde corta cada línea. Una Galera aproximada mostraría números que no coinciden con la página. La barra
  de ajuste da la cifra y la vista Maqueta muestra las líneas reales. Si los redactores la echan de menos en la prueba
  de R5, se pide a la API el corte de líneas.

- En **Maqueta**, la página completa (`GET /issue-pages/{id}/preview`) se muestra como contexto con el contenido
  **guardado**; las cajas del artículo se superponen con el borrador. Usa `ETag` / `If-None-Match`.
- La vista previa de caja no tiene caché: se pide al cambiar a la vista Maqueta y luego con antirrebote de
  **1,5 s**, no en cada tecla.
- Imágenes, avisos y cajas sin permiso aparecen como marcadores grises: es lo que devuelve la API, no un error.
- `503` (motor no disponible) → la vista muestra «Vista previa no disponible» y el resto del editor sigue
  funcionando.

### 4.7 Control de cambios

- El control de cambios está **siempre activo** (decisión R-D2): no hay interruptor para desactivarlo.
- Las marcas sirven para **saber quién cambió qué**, no para aprobar (decisión R-D4). El flujo actual es: el
  redactor escribe, el corrector (o la IA) corrige la gramática y el editor ajusta el sentido; ninguno acepta ni
  rechaza cambios.
- Desde la primera línea, todo lo que se escribe queda marcado con su autor. La vista **Ocultar cambios** es la
  predeterminada para el redactor, para que el texto no se vuelva ilegible.
- El cliente envuelve lo escrito en `insertion` y lo borrado en `deletion`. La API sella `id`, `user_id` y
  `created_at`; el cliente nunca los inventa.
- Panel **Cambios** de consulta: lista por autor y fecha, filtro por autor y salto al texto marcado. **No tiene
  botones de Aceptar ni Rechazar.** Si alguien no está de acuerdo con un cambio, lo vuelve a editar, y esa edición
  también queda marcada.
- **Aceptación automática:** cuando el artículo entra en un estado que crea versión permanente
  (`create_permanent_version`, como debería estar configurado `AR_Terminada`), el servidor aplica todas las marcas
  antes de crear la versión `N.0`: las inserciones se quedan y las supresiones desaparecen. La versión permanente
  queda limpia y las versiones anteriores conservan las marcas, salvo que el estado también tenga
  `remove_intermediate_versions`. Requiere el cambio de la brecha BR1.
- Vista «Mostrar / ocultar cambios», como en InCopy.
- La barra de ajuste y la vista Maqueta miden el texto **como se imprimirá**: las supresiones pendientes no ocupan
  líneas y las inserciones sí. Verificado: `/compose/fit` y `/compose/preview` obtienen el texto con
  `article_field_texts` (`assets/content.py`), que excluye el texto marcado como `deletion`.

### 4.8 Estilos y fuentes

- `GET /brands/{brand_id}/typography` una vez por marca (caché de sesión): `paragraph_styles` por `role` y
  `variant`, `fonts` y `colors` CMYK.
- Correspondencia campo → rol: el rol y la variante viven en la **caja** donde se coloca el campo
  (`style_role`, `style_variant`), no en el texto. En pantalla:
  - artículo colocado → estilo de su caja (`GET /assets/{id}/fit` → `frames`, y el documento de página);
  - artículo sin colocar → estilo por defecto del rol equivalente al campo.
- Fuentes web: `GET /fonts/{id}/web-url` devuelve una URL firmada por una hora solo si `license_web=allowed`
  (`403` si no; `422` para Type 1). Sin licencia web, el editor usa la fuente de respaldo del sistema de diseño y
  muestra «tipografía aproximada». La vista **Maqueta** siempre usa la fuente real porque la compone el servidor.

### 4.9 Notas

- `GET /annotations?asset_id=…`, crear con `POST /annotations` anclada a párrafo y desplazamiento de caracteres;
  editar y borrar solo autor o administrador; **Resolver** / **Reabrir**.
- Las notas se muestran al margen, en el párrafo de su ancla. Si el texto cambió y el ancla ya no es válida, la
  nota sigue en el panel, sin marcar el texto. Es un límite aceptado: la nota no se pierde.
- No hay evento en vivo de notas: el panel se vuelve a pedir al abrir el artículo, al guardar y al volver a la
  pestaña.

### 4.10 Historial

- Panel **Historial** con `GET /assets/{id}/versions`; comparar dos versiones con `/versions/diff` (texto plano);
  **Restaurar** requiere reserva propia y crea una versión nueva.

### 4.11 Estado del flujo

- Menú **Enviar a…** con los destinos de `GET /workflow-states/{state_id}/transitions`, y el siguiente estado
  destacado. Comentario opcional.
- `POST /assets/{id}/state` no exige reserva, pero el cliente **guarda antes** los cambios pendientes.
- `409 invalid_transition` o reserva ajena → aviso en contexto, sin perder el texto.

### 4.12 Eventos en vivo

| Evento | Reacción |
|---|---|
| `asset.content_changed` (este artículo) | En solo lectura: recargar el texto. Con reserva propia: ignorar (soy el autor). |
| `asset.lock_changed` | Actualizar el indicador de reserva; si perdí la reserva, pasar a solo lectura conservando el texto local. |
| `asset.state_changed` | Actualizar estado y destinos. |
| `placement.changed`, `page.changed` | Volver a pedir el ajuste y, en la vista Maqueta, la vista previa. El evento no identifica la caja; volver a pedir es barato y basta. |
| `ready` tras reconexión | Resincronizar artículo, reserva y ajuste. |

## 5. Errores

Se aplica el §3.3 del contrato general. Casos propios:

| Situación | Respuesta | En la UI |
|---|---|---|
| Escribir sin reserva o con reserva ajena | `409 asset_not_checked_out` / `asset_locked` | Solo lectura, aviso con el titular |
| Contenido fuera del esquema | `422` | Aviso con el campo; el texto local se conserva |
| Motor de composición no disponible | `503` | Vista Maqueta desactivada; la barra usa la estimación si la API la devuelve |
| Caja que no es del artículo | `404` en `/compose/preview` | Recargar la ubicación |
| Fuente sin licencia web | `403` en `/fonts/{id}/web-url` | Fuente de respaldo + «tipografía aproximada» |

## 6. Permisos

| Acción | Permiso |
|---|---|
| Ver bandeja | `listed` |
| Abrir, ver ajuste y vistas previas | `read` sobre el artículo (la vista previa de página exige `read` sobre la página) |
| Reservar, guardar, restaurar | `edit` + reserva propia |
| Liberar reserva ajena | Administrador del sistema o de la marca |
| Cambiar estado | `change_state_forward` / `change_state_backward` |
| Notas | Crear con `read`; editar o borrar, autor o administrador |

Las acciones sin permiso se ocultan o se deshabilitan con tooltip, como en el contrato general. Un `403` de la API
siempre manda.

## 7. Atajos de teclado propuestos

| Acción | Atajo |
|---|---|
| Guardar | `Ctrl+S` |
| Reservar / Devolver | `Alt+Shift+R` / `Alt+Shift+D` |
| Vistas Artículo / Maqueta | `Alt+1` / `Alt+2` |
| Mostrar / ocultar cambios | `Ctrl+Shift+E` |
| Nueva nota | `Alt+Shift+N` |
| Intertítulo | `Alt+Shift+2` |
| Siguiente / anterior campo | `Alt+↓` / `Alt+↑` |

Reglas:

- No se usan atajos que el navegador reserva y una página no puede capturar de forma fiable (`Ctrl+1…9`,
  `Ctrl+Shift+R`, `Ctrl+Shift+D`, `Ctrl+W`, `Ctrl+T`, `Alt+←`).
- No se usa `Ctrl+Alt`: en Windows con teclado español equivale a `AltGr` y bloquearía caracteres como `@`, `#` o
  `€`.
- Se validan con redactores en la etapa R5. Los atajos exactos de InCopy solo se adoptan si no chocan con estas
  reglas.

## 8. Brechas de la API

Una sola brecha impide cumplir el contrato:

| ID | Brecha | Propuesta |
|---|---|---|
| BR1 | Al crear la versión permanente `N.0`, la API copia el texto con sus marcas (`assets/state_service.py:211-226`). Las marcas se acumularían para siempre (R-D4). | Antes de crear la versión permanente, aplicar las marcas: conservar el texto de `insertion` sin la marca y eliminar el texto de `deletion`. Si el texto cambió, emitir `asset.content_changed`. Sin campos ni configuración nuevos: reutiliza `create_permanent_version`. Pruebas: marcas aplicadas en `N.0`, la versión anterior conserva las marcas, un artículo sin marcas no cambia. |

**Requisito de configuración (sin cambios en la API):**

- `AR_Terminada` debe tener `create_permanent_version = true`.
- Solo el editor pasa artículos a `AR_Terminada`: el permiso `change_state_forward` se evalúa con el estado
  **actual** del artículo (`access/deps.py:19`) y la matriz de accesos admite concesiones por estado
  (`access/models.py:54`). Se concede `change_state_forward` en el estado anterior a `AR_Terminada` solo al grupo de
  editores. Esto limita todos los avances desde ese estado, no solo el paso a `AR_Terminada`.

**Límites aceptados (no requieren cambios en la API):**

| Límite | Cómo lo resuelve el contrato |
|---|---|
| La reserva es por usuario: dos pestañas del mismo usuario podrían pisarse | `BroadcastChannel`: una sola pestaña editora (§4.2) |
| No hay borrador sin versión en el servidor | Autoguardado en el navegador (§4.4) |
| La API no devuelve el corte de línea | Sin vista Galera; la vista Maqueta muestra las líneas reales (§4.6) |
| Las anclas de las notas se desfasan al editar | La nota se mantiene en el panel (§4.9) |
| `placement.changed` no identifica la caja; no hay evento de notas | Volver a pedir los datos (§4.9, §4.12) |
| La vista previa de la página completa usa el contenido guardado | Las cajas del artículo se superponen con el borrador (§4.6) |

**Descartadas porque nadie las pidió:** estilos por párrafo (R-D3), metas de extensión por asignación y
diccionario ortográfico en la API (se usa el corrector del navegador con `lang="es"`).

## 9. Plan por etapas

| Etapa | Contenido | Criterio de aceptación |
|---|---|---|
| **R1 Fundaciones** | Rutas `/redaccion` y editor diferido; módulo `features/redaccion`; «Abrir en Redacción» desde `/assets`, `/search` y el planillo | Abrir un artículo desde los tres lugares lleva al editor en solo lectura |
| **R2 Editor y reserva** | TipTap con el esquema de la API, reserva implícita, heartbeat, devolver, guardado (§4.4), coordinación entre pestañas | Escribir, guardar y devolver crea la versión esperada; una reserva ajena impide editar sin perder texto |
| **R3 Ajuste y vistas** | Barra de ajuste con borrador, vistas Artículo / Maqueta, estilos y fuentes del catálogo | El ΔL que muestra la barra coincide con el que devuelve la API para el mismo borrador; Maqueta muestra la caja compuesta |
| **R4 Revisión** | Control de cambios, Notas, Historial, Enviar a… | Redactor, corrector y editor editan en secuencia y el panel Cambios muestra cada cambio con su autor; al pasar a `AR_Terminada`, el texto queda limpio y la versión anterior conserva las marcas |
| **R5 Fluidez** | Atajos, bandeja con ajuste, eventos en vivo, accesibilidad | Prueba con dos redactores sin capacitación: abren su nota, la ajustan y la devuelven sin ayuda |

Cada etapa lleva pruebas de componentes con MSW y, desde R2, un flujo E2E con Playwright (pendiente general del
cliente).

## 10. Decisiones

### Tomadas

- **R-D1 (2026-12-02):** solo el guardado del usuario (`Ctrl+S`, Devolver, cambio de estado) crea una versión
  menor. El autoguardado ocurre cada 2 minutos, solo si hay cambios, y guarda una copia en el navegador (§4.4).
- **R-D2 (2026-12-02):** control de cambios siempre activo, sin opción de desactivarlo (§4.7).
- **R-D3 (2026-12-02):** por ahora el redactor no marca párrafos especiales además del intertítulo. Se revisará si
  aparece la necesidad (entrevistas, citas, cierres).
- **R-D4 (2026-12-02):** no hay aprobación de cambios. Nadie acepta ni rechaza a mano; el servidor aplica las marcas
  al crear la versión permanente, en `AR_Terminada`, que pasa el editor después de revisar (§4.7, brecha BR1 y
  requisito de configuración del §8).
- **R-D5 (2026-12-02):** simplicidad ante todo. Se aceptan los límites del §8 (sin vista Galera, autoguardado solo en
  el navegador, notas que pierden su ancla) y BR1 es el único cambio de la API. La falta de Galera se revisa en la
  prueba con redactores de R5.

### Abiertas

Ninguna. Pendiente para cerrar el contrato: implementar BR1 en la API y aplicar el requisito de configuración del §8.
