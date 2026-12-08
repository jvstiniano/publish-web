# ODD Feature: Fase 2 — Maquetación y Redacción web («Diagramar como en papel»)
Branch: `feat/fase-2-maquetacion-redaccion` (stacked on `feat/fase-1-maquetacion-redaccion`) | Delivery strategy: `ask-on-risk` | Forecast: ~900 authored changed lines (actual: 4 commits across code + tests)
Test runner: `npm test` (Vitest) | Typecheck & build: `npm run build` | Lint: `npm run lint`

## Specs

- **S1 (2.1 Colocar artículo por campo desde Contenido):** Añadir un selector/menú en la tarjeta del artículo de `MaquetacionContentPanel.tsx` (*Colocar campo…*: `Título`, `Bajada`, `Firma`, `Cuerpo`, `Epígrafes`, `Destacados`, `Volanta`) con mapeo automático por defecto (`headline→headline`, `standfirst→subhead`, `byline→byline`, `body→body`, `captions→caption`, `highlights→pull_quote`, `kicker→subhead`), editable luego desde el Inspector.
- **S2 (2.2 Encuadre de imagen tipo InDesign — Selección directa A):** En `MaquetacionCanvas.tsx` aplicar el delta de arrastre (`content_dx`, `content_dy`) en tiempo real en modo `direct_select` (`A`); añadir manijas de escala en modo `A` con bloqueo de proporción (`Shift`); y añadir en `MaquetacionInspectorPanel.tsx` tres botones rápidos: **Llenar marco**, **Encajar** y **Restablecer**.
- **S3 (2.3 Crear artículo desde cajas y soltar imagen sobre un Recuadro):**
  1. Permitir selección múltiple (`Shift + clic`) de elementos `box` (`Recuadro`) y mostrar la acción **«Crear artículo desde cajas»** (modal breve: Título, Slugline, Sección, Campo) que crea el artículo en `POST /assets`, genera una colocación por cada recuadro seleccionado con su geometría exacta, las encadena en orden de selección y elimina los `Recuadro` temporales.
  2. Permitir arrastrar/soltar una imagen (o elegir un `Recuadro` destino en `Contenido`) para convertir ese `Recuadro` en una caja de imagen con sus mismas coordenadas y dimensiones.
- **S4 (2.4 Dibujo por arrastre real y colocación inteligente):** Respetar el rectángulo/línea del arrastre al soltar `Filete`/`Recuadro` en `MaquetacionCanvas.tsx` (manteniendo el tamaño por defecto solo si fue un clic sin arrastre); colocar en la posición del soltado al arrastrar desde `Contenido` (preservando `assetType`) o buscar el primer hueco libre de la retícula al usar `+ Colocar`.
- **S5 (2.5 Cadenas de texto visibles en el lienzo):** Dibujar una línea/flecha SVG sutil entre cajas encadenadas en `MaquetacionCanvas.tsx` (al seleccionar una caja de la cadena o activar un toggle, usando `effectiveDocState.chains`) y mostrar un toast de confirmación al completar `Enlazar caja`.
- **S6 (2.6 Quick wins de usabilidad):**
  - Zoom inicial en `Ajustar página` (`Ctrl + 0`) en `MaquetacionPage.tsx`.
  - Confirmar con `Enter` en el Inspector (`MaquetacionInspectorPanel.tsx`) además de `onBlur`.
  - Deshabilitar `+ Colocar` / `Destacado` en `SOLO LECTURA` con tooltip *«Reserva la página para colocar contenido»* en `MaquetacionContentPanel.tsx`.
  - Título de pestaña dinámico (`document.title`): `Planillo | MyPublish`, `Maquetación · Pág. N | MyPublish`, `{Título} · Redacción | MyPublish`.
  - Píldoras sin truncar (`#8` no se recorta como `#..`) en `MaquetacionContentPanel.tsx`, unificar texto de liberación de candado a **Devolver** en Maquetación y Redacción, y resolver el nombre del autor en `HistorialPanel.tsx` si `/users` es accesible al editor.

## Tasks

- [x] **T1** (S1, S2-inspector, S6-all) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `49fb151` — Contenido por campo, Inspector (`Enter` + Llenar/Encajar/Restablecer), Quick wins (`Ctrl+0` inicial, tooltips solo lectura, píldoras `#id`, `Devolver`, `document.title` en Planillo/Maquetación/Redacción, autor en `HistorialPanel`).
- [x] **T2** (S2-canvas, S4, S5) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `daf4343` — Canvas: arrastre/escala en vivo en modo `A`, dibujo por arrastre real de `Filete`/`Recuadro`, colocación inteligente sin apilar, cadenas de texto SVG visibles + toast al enlazar.
- [x] **T3** (S3) | Route: `inline` | Status: `done` | Risk: `none` | Commit: `4182198`, `c4721b5` — Selección múltiple (`Shift + clic`) de `Recuadro`, modal «Crear artículo desde cajas» (`POST /assets` + placements + cadena + limpieza), y soltar/colocar imagen sobre un `Recuadro`, más ajustes de tokens/memoización ESLint y fixtures.

## Log

- **L1 (2026-12-06):** «Continuamos con la Fase 2»
- **L2 (2026-12-06):** Mapeo completado por explorer. Se detectó que `resolveDefaultStyleRole` omitía `kicker`, `standfirst` y `captions`, y que el drop desde Contenido omitía `assetType`. T1–T3 comparten `MaquetacionPage.tsx` y `MaquetacionCanvas.tsx`, por lo que se ejecutan en línea secuencialmente en 3 commits atómicos.
- **L3 (2026-12-06):** T1 (`49fb151`), T2 (`daf4343`) y T3 (`4182198`) completados con tests RED→GREEN y `tsc --noEmit`. Al correr `npm run lint` y `npm run build` globales se detectaron 4 colores hex literales en `MaquetacionCanvas.tsx`, 2 warnings/errores de `preserve-manual-memoization` en `MaquetacionPage.tsx` y 3 campos de fixture en `fase2-maquetacion.test.tsx`; se corrigieron en `c4721b5`.
- **L4 (2026-12-06):** Verificación final completa en verde: `npm run lint` (0 errores), `npm run build` (`tsc -b && vite build` exitoso, 0 errores) y `npx vitest run --maxWorkers=2` (**48/48 archivos, 198/198 pruebas en verde**; una corrida previa saturada tuvo un flake de timeout en `f20-advertising-alerts.test.tsx` que pasó en 3.5 s en el reintento).
