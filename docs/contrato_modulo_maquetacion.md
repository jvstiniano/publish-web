# Contrato del módulo Maquetación — Cliente web (rol InDesign)

**Estado:** propuesta para discusión (no aprobada). **Fecha:** 2026-12-02.
**Alcance:** espacio de trabajo **Maquetación** de `publish-web` para páginas con `layout_engine = web_canvas`, sobre la
API con las mejoras M2–M5 (`docs/propuesta_plan_mejora_api.md`).
**Relación con otros documentos:** complementa `docs/contrato_cliente_web.md` (F25 y Mejoras M2–M5, §5) y
`docs/contrato_modulo_redaccion.md`. **El OpenAPI es la fuente de verdad de rutas y DTOs.** Este documento solo
describe el flujo, las reglas que la UI debe respetar y las brechas de la API.

---

## 1. Propósito

Un diagramador que trabajó años con InDesign debe poder **abrir una página, colocar y ajustar su contenido y enviarla
a imprenta** sin capacitación. El módulo es un espacio de trabajo a pantalla completa sobre **una página**.

**Usuarios:** diagramadores, jefes de diseño y jefes de cierre.

**Fuera de alcance:** páginas maquetadas en InDesign (las maqueta el plugin), escribir texto (módulo Redacción),
planificar el ejemplar (planillo), gestionar avisos (F10, F17), dobles páginas en un solo lienzo y asistencia con IA
(M6).

## 2. Lugar en el cliente

| Lugar | Ruta | Rol |
|---|---|---|
| Planillo | `/flatplan` | Organizar el ejemplar; **doble clic en una página web** abre Maquetación; en una de InDesign, el panel actual (MQ-D1) |
| **Maquetación** | `/maquetacion/paginas/$pageId` | Espacio de trabajo a pantalla completa |
| Redacción | `/redaccion/articulos/$assetId` | Escribir el texto de un artículo colocado |

- Código en `src/features/maquetacion/`. El editor actual del lienzo (`features/flatplan/components/WebCanvas*`,
  ruta `/flatplan/pages/$pageId/canvas`) **se mueve** aquí y la ruta vieja redirige a la nueva. Comparte solo
  `src/shared/`.
- Ruta diferida (*lazy route*).
- Desde una caja de artículo: **«Abrir en Redacción»** (doble clic con la herramienta Texto, como editar en InCopy).

## 3. Equivalencias con InDesign

Se imitan conceptos, nombres de paneles, herramientas y atajos; no el aspecto visual de Adobe.

| En InDesign | En Maquetación | Sostén en la API |
|---|---|---|
| *Check Out* del documento | **Reservar página** | `PUT /issue-pages/{id}/layout/canvas/reservation` |
| Guardar | Guardado automático del documento de página | `PUT .../layout/canvas` (`schema_version: 1`) |
| Páginas maestras / plantillas | Panel **Plantillas** (página vacía) | `PUT .../layout/canvas/template`, `GET /brands/{id}/layout-templates` |
| Colocar (`Ctrl+D`) | Panel **Contenido**: arrastrar al lienzo o a un hueco | `POST .../layout/canvas/placements` (con o sin `slot_id`) |
| Herramienta Selección / Selección directa | Mover la caja / mover la imagen dentro de la caja | `PATCH .../canvas/placements/{id}` (`content_dx/dy`, `scale_x/y`) |
| Enlazar marcos de texto | **Enlazar cajas** de un artículo | `chains` del documento v1 |
| Texto desbordado (`+` rojo) | Indicador de desborde en la última caja | `POST /compose/fit` |
| Filetes, recuadros, folio | Herramientas **Filete**, **Recuadro**, **Folio** | `frames` del documento v1 |
| Ceñir texto | Recuadros que excluyen texto, **Exclusiones** | `excludes_text`, `exclusions` |
| Panel Vínculos | Panel **Vínculos** (versión colocada, fijada o vigente) | `GET .../canvas/linked-assets`, `pinned_*_version` |
| Estilos de párrafo | Estilo por caja con los nombres del catálogo | `style_role`, `style_variant`, `style_overrides` |
| Comprobación preliminar | Panel **Comprobación** | `problems` de `GET .../layout/document`; `report` de la salida |
| Vista previa de separaciones | Panel **Separaciones** | `GET .../print-outputs/{id}/separations/{ink}` |
| Exportar PDF de imprenta | **Enviar a…** un estado de salida y panel **Salida** | `POST .../layout/state`, `GET .../print-outputs` |

## 4. Flujos y reglas

### 4.1 Abrir

1. `GET .../layout/canvas` y `GET .../layout/document` (requieren `read`). Una página de otro motor responde `409`:
   el planillo no ofrece Maquetación para ella.
2. Abre **en solo lectura**, con la reserva visible arriba, como Redacción:
   - libre → botón **Reservar**;
   - reservada por otro → nombre y vencimiento, sin edición.
3. **Reserva implícita:** el primer cambio en una página libre toma la reserva. Se renueva cada **10 minutos** con el
   mismo `PUT` (vence a los 30) y se libera al cerrar (`DELETE .../reservation/{reservation_id}`). Si la renovación
   falla con `409`, el lienzo pasa a solo lectura y conserva los cambios no guardados para copiarlos.
4. Una sola pestaña editora por página (`BroadcastChannel`), como en Redacción.

### 4.2 Lienzo

- Unidades en **mm**, origen arriba a la izquierda, tamaño de `CanvasRead.width/height`.
- **Retícula** de la marca visible y con imán; las guías inteligentes alinean con bordes y centros de otras cajas.
- Se dibuja en orden z de `GET .../layout/document` (`z_order`).
- **Contenido real en cada caja:**
  - artículo: el PNG de `POST /compose/preview` de esa caja (las líneas exactas que se imprimirán);
  - imagen: su rendición de vista previa (F16), con el recorte y la escala de la caja;
  - aviso: el arte aprobado (`GET .../canvas/ads`), no editable.
- La vista previa de página completa (`GET /issue-pages/{id}/preview`) **no** se usa en el lienzo: dibuja imágenes y
  avisos en gris. Sirve para miniaturas.
- Zoom: `Ctrl +`/`Ctrl -`, `Ctrl 0` (ajustar página), `Ctrl 1` (100 %).

### 4.3 Guardado

Hay dos dueños de los datos y cada uno se guarda por su ruta:

| Dato | Ruta | Cuándo |
|---|---|---|
| Cajas con activo (artículo, imagen) | `POST` / `PATCH .../canvas/placements` | Al soltar (fin de arrastre o de cambio en el inspector) |
| Filetes, recuadros, folios, exclusiones, cadenas, estado del editor | `PUT .../layout/canvas` (`schema_version: 1`) | Con antirrebote de 1 s después del último cambio |

- Toda escritura envía la `revision` leída y el `reservation_id`; las de caja, además, su `updated_at`. Un `409` por
  `revision` o `updated_at` vuelve a leer la página y muestra el aviso «La página cambió en otra sesión»; **nunca se
  reintenta a ciegas**.
- Llenar un hueco (`slot_id`) cambia la `revision`: volver a leerla.
- No se copia texto ni datos de imágenes en el documento: solo referencias.

### 4.4 Colocar y enlazar

- Panel **Contenido**: artículos e imágenes elegibles de la página (`GET .../layout/content`), con buscador.
- Arrastrar a un hueco de la plantilla llena el hueco; arrastrar al lienzo crea una caja del tamaño soltado.
- Primera colocación de una imagen: puede hacerla avanzar en el workflow (F25); un `409` o `403` se muestra tal cual.
- **Enlazar cajas:** clic en el puerto de salida de una caja y luego en otra caja **del mismo artículo**, como en
  InDesign. Actualiza `chains` y guarda el documento.
- **Destacados:** una caja del mismo artículo con `article_field = highlights` y estilo `pull_quote`.

### 4.5 Ajuste

- Cada artículo de la página muestra su estado de ajuste con `POST /compose/fit` (sin borrador): `+` rojo en la
  última caja si hay desborde, ΔL en el panel Vínculos.
- Se recalcula al recibir `asset.content_changed` del artículo y después de cambiar sus cajas.

### 4.6 Vínculos

- Panel **Vínculos**: por caja, activo, versión colocada y si está fijada (`content_version.pinned`).
- Una caja fijada a una versión anterior a la vigente muestra el aviso de vínculo desactualizado y la acción
  **Actualizar vínculo** (quita la fijación).
- Se refresca ante `placement.changed` y `asset.content_changed`.

### 4.7 Comprobación y salida

- Panel **Comprobación**: los `problems` de `GET .../layout/document` (caja fuera de página, activo de otro ejemplar,
  fuera de retícula) y los desbordes del §4.5. Informan, no bloquean.
- **Enviar a…** usa `POST .../layout/state`. Al entrar en un estado de salida la API encola la salida de imprenta.
- Panel **Salida**: intentos de `GET .../print-outputs`, del más nuevo al más antiguo, con estado, informe de
  preflight, separaciones C, M, Y y K, descarga del PDF cuando `available` es `true` y **Reintentar**
  (`POST .../print-outputs/retry`).
- Mientras haya un intento `pending`, se vuelve a consultar la lista cada 5 s (no hay evento de finalización).
- `print_output.stale` marca intentos como obsoletos: se vuelve a consultar la lista.

### 4.8 Eventos en vivo

| Evento | Efecto |
|---|---|
| `page.changed` del ámbito | Si no tengo la reserva, volver a leer la página |
| `placement.changed` | Volver a leer cajas y vínculos |
| `asset.content_changed` de un activo colocado | Volver a pedir su preview y su ajuste |
| `print_output.stale` | Volver a leer la salida |

## 5. Errores

Los del F25, M3, M4 y M5 en `docs/contrato_cliente_web.md`. La UI muestra el `detail` de la API; los `409` de
concurrencia siguen el §4.3.

## 6. Permisos

| Acción | Permiso |
|---|---|
| Abrir | `read` en la página |
| Reservar, editar, colocar, reintentar la salida | `edit_geometry` en la página |
| Colocar un activo | además `read` en el activo |
| Enviar a… | `change_state_forward` o `change_state_backward` en el estado actual de la página |

## 7. Atajos de teclado propuestos

| Atajo | Acción (como en InDesign) |
|---|---|
| `V` / `A` | Selección / Selección directa (imagen dentro de la caja) |
| `T` | Texto: doble clic abre el artículo en Redacción |
| `\` | Filete |
| `F` | Recuadro |
| `Ctrl+D` | Colocar (abre el panel Contenido) |
| Flechas / `Mayús`+flechas | Mover 1 mm / 5 mm |
| `Supr` | Quitar la caja |
| `Ctrl+Z` / `Ctrl+Mayús+Z` | Deshacer / rehacer documento y geometría (MQ-D2) |
| `Ctrl +` / `Ctrl -` / `Ctrl 0` / `Ctrl 1` | Zoom |

## 8. Brechas de la API

| ID | Brecha | Propuesta |
|---|---|---|
| MB1 | Quitar una caja usa `DELETE /placements/{id}` (`flatplan/placement_service.py:460`), que no pide la reserva ni la `revision` del lienzo y deja su id en las `chains` del documento. | `DELETE /issue-pages/{id}/layout/canvas/placements/{placement_id}` con `revision` y `reservation_id`, que quita la caja de sus cadenas en la misma transacción. **Implementada (2026-12-03):** cuerpo JSON `CanvasEdit`, responde `204`; la `revision` solo cambia si se tocó una cadena, así que el cliente vuelve a leer el lienzo. |
| MB2 | Los folios no se dibujan ni en la vista previa ni en la salida de imprenta (`compose/preview.py:8,302`; la salida usa el mismo dibujo, `layout/print_output_jobs.py:20`). Una página saldría impresa sin número ni fecha. | Componer el marco `folio` con el estilo de rol `folio` y el número de página, la fecha del ejemplar y el nombre de la marca. **Implementada (2026-12-03)** con el formato de MQ-D3; sin estilo `folio`, o si la línea no cabe, la vista previa muestra un gris y la salida de imprenta falla. |

**Límites aceptados (no requieren cambios en la API):**

| Límite | Cómo lo resuelve el contrato |
|---|---|
| No hay evento de fin de la salida de imprenta | Consultar cada 5 s mientras haya un intento `pending` (§4.7) |
| `placement.changed` y `page.changed` invalidan el ámbito, no una caja | Volver a leer la página (§4.8) |
| La vista previa de página dibuja imágenes y avisos en gris | El lienzo dibuja cada caja por su cuenta (§4.2) |

## 9. Plan por etapas

| Etapa | Contenido | Criterio de aceptación |
|---|---|---|
| **MQ1 Fundaciones** | Ruta `/maquetacion/paginas/$pageId`, mover el editor de F25, reserva implícita, lienzo en mm con retícula | Doble clic en una página web del planillo abre Maquetación; dos usuarios no pueden editar la misma página |
| **MQ2 Documento** | Filetes, recuadros, folios, exclusiones, cadenas; guardado del §4.3; plantillas y huecos | Lo dibujado se conserva al volver a abrir y una `revision` vieja no pisa otra sesión |
| **MQ3 Contenido** | Panel Contenido, colocar, previews reales de cajas, ajuste y desborde, Vínculos | La caja de artículo muestra las mismas líneas que la salida de imprenta |
| **MQ4 Salida** | Comprobación, Enviar a…, panel Salida, separaciones, reintento | Una página llega a imprenta y se descarga un PDF aceptado por la imprenta |
| **MQ5 Fluidez** | Atajos, eventos en vivo, accesibilidad | Prueba con dos diagramadores sin capacitación: colocan, ajustan y envían una página sin ayuda |

## 10. Decisiones

### Tomadas

- **MQ-D0 (2026-12-02):** el planillo sigue siendo el planificador; doble clic en una página abre Maquetación
  (decisión de los cuatro lugares del cliente).
- **MQ-D1 (2026-12-02):** el doble clic en una página de InDesign abre el panel actual del planillo (vista previa,
  versiones y PDF web). Maquetación solo abre páginas del lienzo web.

- **MQ-D2 (2026-12-02):** `Ctrl+Z` deshace solo los cambios de la sesión sobre el documento (filetes, recuadros,
  folios, exclusiones, cadenas) y la geometría de las cajas, volviendo a enviar el valor anterior con la `revision`
  vigente. Colocar y quitar contenido no se deshace. Un `409` al deshacer vacía la pila y vuelve a leer la página.

- **MQ-D3 (2026-12-03):** el folio va espejado por paridad, como en InDesign: en la página par, alineado a la
  izquierda, `12 | Jueves, 3 de diciembre de 2026 | La República`; en la impar, alineado a la derecha,
  `La República | Jueves, 3 de diciembre de 2026 | 12`. La fecha va en español.

### Abiertas

Ninguna. MB1 y MB2 están implementadas en la API (2026-12-03); el contrato no tiene brechas pendientes.
