# Sistema de Diseño del Cliente Web — MyPublish «Conecta»

**Fuentes:** `docs/prd_mypublish.md`, `docs/contrato_cliente_web.md` y la pieza gráfica institucional «CONECTA» de la organización.
**Alcance:** lenguaje visual, tokens, temas claro y oscuro, y patrones de las pantallas de las etapas C0 a C3 del cliente.
**Estado:** propuesta (2026-11-14). Los tokens son independientes de la librería; el §13 los traduce a Mantine, que es la recomendación de D-C2.

El contrato del cliente define **qué** hace la UI y **qué** le pide al API. Este documento define **cómo se ve, cómo se siente y cómo se comporta**. Si los dos chocan, manda el contrato y este documento se corrige.

Vista previa navegable de los dos temas: [`docs/diseno_cliente_web_preview.html`](diseno_cliente_web_preview.html) (un solo archivo, sin dependencias; se abre en el navegador).

---

## 1. Concepto: un solo hilo

En la pieza «CONECTA» las letras están sueltas, a distintas alturas y con distinta orientación, pero **una sola línea fina las recorre y las une** en una palabra.

Eso es MyPublish. Directores, editores, redactores, fotógrafos, diseñadores, correctores y comerciales trabajan por separado, cada uno a su ritmo, y el sistema los une en **un único ejemplar** que tiene que llegar a imprenta a una hora exacta.

De la pieza tomamos tres cosas y dejamos el resto:

| Tomamos | Para qué |
|---------|----------|
| **La paleta**: azul real, violeta eléctrico, fucsia, ocre y menta sobre un índigo profundo | Identidad y significado del color |
| **El hilo**: la línea redondeada que conecta las letras | Motivo gráfico para relaciones y flujo (workflow, dossiers, estados de una reserva) |
| **La trama**: las rayas diagonales de los círculos | Patrón para «espacio reservado pero todavía vacío» en el planillo |

Dejamos el confeti: globos, nubes, cubos flotantes y el degradado a pantalla completa. Son perfectos para un afiche y agotadores para quien pasa ocho horas frente al planillo.

**Personalidad:** serena, precisa, editorial. Una sala de control en noche de cierre: todo está a la vista, nada grita hasta que de verdad hace falta.

---

## 2. Principios

1. **El contenido es el protagonista.** La interfaz es el marco, no el cuadro. Superficies neutras; el color de marca se reserva para la acción principal y la identidad.
2. **El color significa algo.** Cada color tiene un único rol. Nunca se usa un color solo por decoración, y nunca el color es la única señal (siempre va con texto o ícono).
3. **Todo está conectado.** Si dos cosas se relacionan (un activo y su dossier, un estado y su transición, una reserva y su página), la UI muestra el hilo que las une.
4. **Calma bajo presión.** La urgencia escala de a poco: informativo, advertencia, peligro. Si todo es rojo, nada es urgente.
5. **El papel sigue siendo papel.** Lo que representa una página impresa se ve como papel en los dos temas. El tema oscuro oscurece el escritorio, no la página.
6. **Densidad para profesionales.** Es un back-office de uso intensivo: se prefiere información densa y legible a espacios vacíos de landing page.

---

## 3. Lectura de la pieza

| Elemento de la pieza | Color aproximado | Rol en el sistema |
|----------------------|------------------|-------------------|
| Laterales en sombra de las letras 3D, fondo profundo | Índigo noche `#110F24` – `#2E2A52` | Neutros del tema oscuro (`tinta`) |
| Violeta del fondo y de las esferas | Violeta `#5B43E5` | **Primario**: acción principal, foco, selección (`conecta`) |
| Azul real del cielo | Azul `#2F4BE0` | Información, enlaces secundarios (`cielo`) |
| Fucsia de las esferas rayadas | Fucsia `#C21577` | **Acento** de marca: identidad, novedades, el usuario actual (`fucsia`) |
| Ocre de las esferas rayadas | Ocre `#DE7A1C` | Advertencia y espacio comercial (`sol`) |
| Menta del globo aerostático | Menta `#21A97D` | Éxito, aprobado, listo (`globo`) |
| Blanco de las caras de las letras | `#FFFFFF` | Superficie y «papel» |

> Los valores se extrajeron a ojo de la imagen. Conviene confirmarlos con el manual de marca de la organización (D-D1).

---

## 4. Color

### 4.1 Escalas de marca

Diez tonos por color, del más claro (0) al más oscuro (9). El formato coincide con lo que espera Mantine.

| Escala | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|--------|---|---|---|---|---|---|---|---|---|---|
| `conecta` (violeta) | `#F1EEFF` | `#E0DAFF` | `#C1B4FF` | `#A08DFF` | `#8470FA` | `#6F58F2` | `#5B43E5` | `#4B34C9` | `#3D2AA3` | `#2F207D` |
| `fucsia` | `#FFEAF5` | `#FFCCE6` | `#FB9ACD` | `#F567B3` | `#EC3F9D` | `#DB2189` | `#C21577` | `#A01063` | `#7E0D4F` | `#5C0A3A` |
| `cielo` (azul) | `#ECF0FF` | `#D3DCFF` | `#A9BAFF` | `#7D95FF` | `#5875FB` | `#3E5BF0` | `#2F4BE0` | `#263DBA` | `#1F3194` | `#18256E` |
| `sol` (ocre) | `#FFF4E8` | `#FFE3C4` | `#FCC88E` | `#F5AA5A` | `#EC9035` | `#DE7A1C` | `#C66512` | `#A2510E` | `#7E3F0C` | `#5B2D09` |
| `globo` (menta) | `#E8FBF4` | `#C6F3E2` | `#93E6C9` | `#5FD4AC` | `#38C193` | `#21A97D` | `#168C68` | `#127053` | `#0F5641` | `#0B3E2F` |
| `alerta` (rojo) | `#FFECEE` | `#FFD0D5` | `#FFA3AC` | `#FF7A85` | `#F5525F` | `#E33447` | `#C8283A` | `#A51F30` | `#821927` | `#5E121C` |
| `papel` (neutro claro) | `#F7F7FB` | `#F0F0F7` | `#E3E3EE` | `#CFCFDF` | `#A9A8C0` | `#86849F` | `#5A5873` | `#45435C` | `#2D2B42` | `#16142B` |
| `tinta` (neutro oscuro) | `#EDEBFA` | `#C9C6E0` | `#A3A0C2` | `#7D7AA0` | `#37325F` | `#2E2A52` | `#221E40` | `#1A1733` | `#110F24` | `#0B0919` |

Los neutros no son grises puros: llevan un leve tinte índigo, el mismo de las sombras de la pieza. Eso es lo que hace que el conjunto se sienta de la marca aun cuando no hay color.

`alerta` no está en la pieza. Se agrega porque el fucsia es acento de marca y **no puede** significar error: un usuario no debe confundir «esto es nuestro» con «esto está mal».

### 4.2 Tokens semánticos

Los componentes **nunca** usan una escala directamente: usan estos tokens, que cambian con el tema. Contraste medido con la fórmula de WCAG 2.2 contra `surface`.

| Token | Claro | Oscuro | Uso | Contraste (claro / oscuro) |
|-------|-------|--------|-----|----------------------------|
| `--mp-bg` | `#F7F7FB` | `#110F24` | Fondo de la aplicación | — |
| `--mp-surface` | `#FFFFFF` | `#1A1733` | Tarjetas, tablas, paneles | — |
| `--mp-surface-raised` | `#FFFFFF` | `#221E40` | Menús, modales, popovers | — |
| `--mp-surface-sunken` | `#F0F0F7` | `#0B0919` | Lienzo del planillo y de la grilla de avisos | — |
| `--mp-border` | `#E3E3EE` | `#2E2A52` | Divisores decorativos | — |
| `--mp-border-strong` | `#86849F` | `#7D7AA0` | Bordes de campos y controles (WCAG 1.4.11) | 3.61 / 4.25 |
| `--mp-text` | `#16142B` | `#EDEBFA` | Texto principal | 17.96 / 14.71 |
| `--mp-text-muted` | `#5A5873` | `#A3A0C2` | Texto secundario, etiquetas | 6.82 / 6.89 |
| `--mp-text-faint` | `#86849F` | `#7D7AA0` | Marcadores de posición, texto grande no esencial | 3.61 / 4.25 |
| `--mp-primary` | `#5B43E5` | `#A08DFF` | Enlaces, foco, selección | 6.21 / 6.38 |
| `--mp-primary-fill` | `#5B43E5` | `#6F58F2` | Fondo del botón principal (texto blanco) | 6.21 / 4.82 |
| `--mp-accent` | `#C21577` | `#F567B3` | Acento de marca | 5.73 / 6.15 |
| `--mp-info` | `#2F4BE0` | `#7D95FF` | Información | 6.55 / 6.27 |
| `--mp-success` | `#127053` | `#5FD4AC` | Éxito, aprobado | 6.05 / 9.47 |
| `--mp-warning` | `#A2510E` | `#F5AA5A` | Advertencia | 5.65 / 8.88 |
| `--mp-danger` | `#C8283A` | `#FF7A85` | Error, destructivo, vencido | 5.50 / 6.90 |
| `--mp-paper` | `#FFFFFF` | `#FFFFFF` | Miniaturas de página (principio 5) | — |
| `--mp-paper-ink` | `#16142B` | `#16142B` | Texto sobre el papel | 17.96 / 17.96 |

Reglas:

- `--mp-text-faint` solo para marcadores de posición y texto de 18 px o más. Nunca para información que el usuario necesita leer.
- Cada estado (`info`, `success`, `warning`, `danger`) tiene además una superficie tenue: `color-mix(in oklab, var(--mp-<estado>) 12%, var(--mp-surface))` en claro y `20%` en oscuro, para avisos y fondos de chips.
- El foco visible es un anillo de 2 px de `--mp-primary` con 2 px de separación. No se elimina nunca.

### 4.3 La aurora

El degradado de la pieza se conserva como firma, en dosis mínimas:

```css
--mp-aurora: linear-gradient(120deg, #2F4BE0 0%, #5B43E5 45%, #C21577 100%);
```

| Se usa en | No se usa en |
|-----------|--------------|
| El hilo de 3 px en el borde superior de la aplicación | Fondos de tarjetas, tablas o formularios |
| El panel ilustrado de la pantalla de login | Detrás de texto de párrafo |
| El monograma de la marca y el avatar del usuario actual | Botones (el botón principal es violeta sólido) |
| La barra de progreso hacia el cierre del ejemplar | Más de una vez por pantalla, salvo el hilo superior |

### 4.4 Colores definidos por los usuarios

El API deja que los administradores elijan colores libres: `sections.color` (por defecto `#3B82F6`), `workflow_states.color` (por defecto `#64748B`) y `users.track_changes_color` (por defecto `#2563EB`), todos como `#RRGGBB`. El sistema no controla esos valores, así que **nunca** se pone texto encima de ellos sin comprobar el contraste.

| Dato | Representación | Por qué |
|------|----------------|---------|
| Color de sección | Banda de 4 px en el borde superior de la miniatura de página; punto de 8 px junto al nombre en listas | El color identifica, el nombre informa |
| Color de estado de workflow | Chip: punto del color + nombre en `--mp-text` sobre una superficie tenue con el color mezclado al 14 % (claro) o 22 % (oscuro) | Legible con cualquier color elegido |
| Color de control de cambios | Inserciones con fondo del color al 18 % y subrayado de 2 px del color pleno; eliminaciones tachadas con el mismo color | Cada autor se distingue sin perder legibilidad |

Utilidades en `shared/ui/color/`:

- `tint(hex, scheme)`: devuelve la superficie tenue (`color-mix` en oklab con `--mp-surface`).
- `readableOn(hex)`: devuelve `--mp-paper-ink` o `#FFFFFF`, el de mayor contraste. Se usa solo cuando un diseño exige texto sobre el color pleno (por ejemplo, un avatar con iniciales).
- `ensureVisible(hex, scheme)`: si el color tiene menos de 3:1 contra `--mp-surface` (por ejemplo, un amarillo claro en tema claro), agrega un borde de 1 px de `--mp-border-strong` al punto o a la banda.

### 4.5 Color del dominio

**Estados de una reserva publicitaria** (`BookingStatus`). Siempre con ícono y texto; el color acompaña.

| Estado | Nombre en la UI | En la grilla de la página | Chip |
|--------|-----------------|---------------------------|------|
| `reserved` | Reservado | Contorno ocre punteado con **trama** diagonal: espacio apartado, sin arte | `sol` |
| `placed` | Ubicado | Bloque ocre tenue con contorno sólido | `sol` |
| `art_received` | Arte recibido | Bloque azul tenue con miniatura del arte | `cielo` |
| `in_review` | En revisión | Bloque violeta tenue | `conecta` |
| `approved` | Aprobado | Bloque menta tenue con marca de verificación | `globo` |
| `cancelled` | Cancelado | Contorno neutro discontinuo, nombre tachado; oculto por defecto | neutro |

El recorrido de estados se dibuja con el **hilo** (§8): nodos unidos por una línea, el estado actual relleno, los pasados con check y los futuros en contorno.

**Urgencia del cierre** (`issues` y deadlines por sección y estado):

| Tiempo al deadline | Tratamiento |
|--------------------|-------------|
| Más de 2 h | Hora en `--mp-text-muted`. Sin color |
| Entre 2 h y 30 min | Chip `warning` con reloj |
| Menos de 30 min | Chip `danger` con reloj |
| Vencido | Chip `danger` relleno, texto «Vencido hace 12 min» |

Los umbrales son una propuesta para validar con las redacciones (D-D4). No hay parpadeos ni animaciones permanentes: la única animación de urgencia es una transición de color al cruzar un umbral.

**Tipos de activo** (`AssetType`). Los distingue el ícono, no el color:

| Tipo | Ícono (Tabler) |
|------|----------------|
| `dossier` | `IconFolders` |
| `article` | `IconArticle` |
| `image` | `IconPhoto` |
| `layout` | `IconLayout` |
| `ad` | `IconAd2` |
| `task` | `IconChecklist` |
| `template` | `IconTemplate` |

**Páginas en blanco y negro** (`is_color = false`): la miniatura muestra la etiqueta «B/N» y las imágenes de la previsualización en escala de grises.

---

## 5. Tipografía

Una publicación merece una tipografía editorial, pero un back-office necesita una tipografía de interfaz. Usamos las dos, cada una en su lugar.

| Rol | Familia | Uso |
|-----|---------|-----|
| Interfaz | **Inter** (variable) | Todo el texto de la UI |
| Editorial | **Newsreader** (variable) | Títulos de pantalla, nombre del ejemplar, títulos y bajadas en el editor de artículos y en la previsualización |
| Datos | **JetBrains Mono** | Ids, `instance` de errores, valores técnicos |

- Todas son de licencia OFL y se sirven desde el propio cliente con `@fontsource-variable/*`. No se usan CDN de fuentes: la CSP estricta de D-C3 lo impide y además se evita depender de un tercero.
- Folios, horas, contadores y columnas numéricas usan `font-variant-numeric: tabular-nums` para que no bailen.
- Respaldos: `Inter, "Segoe UI", system-ui, sans-serif`; `Newsreader, Georgia, serif`.

| Token | Tamaño / interlineado | Peso | Familia |
|-------|-----------------------|------|---------|
| `display` | 32 / 40 | 600 | Editorial |
| `h1` | 24 / 32 | 600 | Editorial |
| `h2` | 20 / 28 | 600 | Interfaz |
| `h3` | 16 / 24 | 600 | Interfaz |
| `body` | 14 / 22 | 400 | Interfaz |
| `body-sm` | 13 / 20 | 400 | Interfaz |
| `caption` | 12 / 16 | 500 | Interfaz |
| `overline` | 11 / 16, mayúsculas, +0.06 em | 600 | Interfaz |

El texto base es de 14 px porque la UI es densa. El editor de artículos usa 17 px en la editorial para leer como se lee un diario.

---

## 6. Espacio, forma y profundidad

**Espaciado:** base de 4 px. Escala: `4, 8, 12, 16, 24, 32, 48, 64`.

**Radios:** `xs 2` (chips de estado dentro de la grilla), `sm 4` (campos), `md 8` (tarjetas y botones, por defecto), `lg 12` (modales). Las miniaturas de página tienen radio `2`: el papel tiene esquinas.

**Elevación:** sombras con tinte índigo, nunca negras.

| Nivel | Claro | Oscuro |
|-------|-------|--------|
| 0 | Sin sombra, borde `--mp-border` | Sin sombra, borde `--mp-border` |
| 1 (tarjeta) | `0 1px 2px rgb(22 20 43 / 0.06)` | Superficie un tono más clara, sin sombra |
| 2 (menú) | `0 4px 12px rgb(22 20 43 / 0.10)` | `--mp-surface-raised` + borde `--mp-border` |
| 3 (modal) | `0 12px 32px rgb(22 20 43 / 0.16)` | `--mp-surface-raised` + `0 12px 32px rgb(0 0 0 / 0.5)` |

En el tema oscuro las sombras casi no se ven, así que la profundidad se expresa **aclarando la superficie**: cuanto más arriba, más clara.

---

## 7. Movimiento

| Token | Duración | Uso |
|-------|----------|-----|
| `fast` | 120 ms | Hover, foco, cambios de color |
| `base` | 200 ms | Menús, popovers, chips |
| `slow` | 320 ms | Modales, paneles laterales, reordenar páginas |

Curva única: `cubic-bezier(0.2, 0.8, 0.2, 1)`. Con `prefers-reduced-motion: reduce` todas las duraciones pasan a 0 y el arrastre del planillo deja de animar el desplazamiento de las demás páginas.

---

## 8. Motivos gráficos

**El hilo.** Una línea de 1.5 px, de extremos redondeados, en `--mp-border-strong`; el tramo recorrido va en `--mp-primary`. Es el único recurso decorativo que se repite en todo el sistema, y siempre significa «conexión»:

- recorrido de estados de una reserva y de un activo;
- diagrama de transiciones `forward`/`backward` del workflow (las `backward`, punteadas);
- miembros de un dossier unidos al activo principal;
- indicador de carga: un punto que recorre un hilo corto (en lugar de un spinner genérico);
- ilustraciones de estados vacíos.

**La trama.** Rayas diagonales a 45°, 1 px cada 6 px. Significa «apartado, todavía vacío»: reservas `reserved` y páginas sin sección asignada.

**El monograma.** Las letras «MP» como bloques isométricos, en homenaje a las letras 3D de la pieza. Solo en el logo, el favicon y la pantalla de login.

---

## 9. Estructura de la aplicación

```text
┌───────────────────────────── hilo aurora 3 px ─────────────────────────────┐
│ [MP] MyPublish │ Diario Central ▾ › Ejemplar 14/11 ▾ │ ⏱ cierre 22:30 │ 🔍 │ ◐ │ (JH) │
├────────────┬───────────────────────────────────────────────────────────────┤
│ Planillo   │                                                               │
│ Activos    │                    Área de trabajo                            │
│ Dossiers   │                                                               │
│ Reservas   │                                                               │
│ ────────── │                                                               │
│ Admin ▸    │                                                               │
└────────────┴───────────────────────────────────────────────────────────────┘
```

- **Barra de contexto.** Marca y ejemplar se eligen arriba y gobiernan toda la pantalla, porque los permisos efectivos (§4 del contrato) dependen de ese contexto. El ejemplar actual de la marca viene seleccionado.
- **Navegación lateral.** 248 px expandida, 64 px colapsada (solo íconos con tooltip). La sección «Admin» solo aparece para administradores del sistema.
- **Cierre visible.** La hora de cierre del ejemplar está siempre en la barra, con el tratamiento de urgencia del §4.5.
- **Botón de tema** (◐, un solo ícono que alterna claro y oscuro, §11) y **menú de usuario** a la derecha.
- **Densidad.** Cómoda (filas de 40 px) o compacta (32 px), por usuario, guardada localmente.
- **Tamaños de pantalla.** Diseño para escritorio desde 1280 px; utilizable desde 1024 px con la navegación colapsada. El móvil queda fuera del alcance de C0 a C3.

---

## 10. Patrones de pantalla

### Login

Pantalla dividida: a la izquierda, el panel con la aurora, el monograma isométrico y el hilo recorriendo la palabra «MyPublish»; a la derecha, el formulario sobre `--mp-surface`. Es la única pantalla donde la marca se luce: después, la interfaz se retira.

### Planillo (F06)

La pantalla insignia.

- Lienzo en `--mp-surface-sunken`; las páginas son **papel blanco en los dos temas**, con la proporción real de `width`/`height`.
- Los pliegos se muestran como pares unidos por un lomo de 1 px. Si `reading_order_reversed` está activo, el orden se invierte y la barra lo indica con la etiqueta «Lectura invertida».
- Cada miniatura muestra: banda de color de la sección, folio en tabular, nombre de la sección, chip del estado, avisos ubicados con su tratamiento del §4.5 y la etiqueta «B/N» si corresponde.
- Arrastrar levanta la página (nivel 2) y deja un hueco con la trama. Con teclado: `Espacio` toma, flechas mueven, `Espacio` suelta, `Esc` cancela (sensor de teclado de dnd-kit).
- Mientras el `reorder` está en vuelo, la vista no cambia de forma optimista: se reemplaza con el `FlatplanRead` que devuelve el API (regla del contrato). Un `409` o `422` se muestra en un aviso sobre el lienzo y el orden vuelve al anterior sin recargar la pantalla.
- Zoom en tres niveles: resumen (solo folios y colores), normal y detalle.

### Activo y editor de artículo (F08)

- Dos columnas: el editor por bloques al centro, con la tipografía editorial; un panel lateral con estado, sección, `metadata` (formulario generado desde las propiedades personalizadas), dossier e historial.
- Las acciones sin permiso efectivo se ocultan si no aplican al rol y se deshabilitan con tooltip «Sin permiso para …» si el usuario podría esperarlas. Un `403` del API siempre manda.
- El historial es una línea de tiempo con el hilo; el diff marca inserciones y eliminaciones con `success` y `danger` tenues, más el símbolo `+`/`−`.

### Workflow (F05)

Los estados de cada tipo de activo se ven como nodos en fila (por `sort_order`) unidos por el hilo: transiciones `forward` en línea continua arriba, `backward` punteadas abajo.

### Reservas y área útil (F10)

La grilla de la página se dibuja con sus columnas y módulos sobre papel. Las reservas son bloques con el tratamiento del §4.5. Un solapamiento rechazado (`409`) resalta el área en conflicto con un contorno `danger` durante unos segundos y muestra el aviso con el texto propio de la UI.

### Tablas de administración (F01, F02, F07, F09)

Tabla sobre `--mp-surface` con encabezado fijo en `overline`, filas con hover tenue y acciones al final de la fila. Paginación por `limit`/`offset` al pie con el `total`. Los formularios de alta y edición se abren en un panel lateral para no perder la tabla de vista.

### Auditoría (F04)

Lista cronológica densa, en `body-sm`, con ids en monoespaciada y filtros arriba.

### Errores

Cada estado del contrato (§3.3) tiene una sola forma de mostrarse:

| Estado | Presentación |
|--------|--------------|
| `422` | Mensaje en rojo bajo cada campo; los errores sin campo, en un aviso al tope del formulario |
| `409` | Aviso `warning` en contexto (sobre el formulario o el lienzo), con un texto propio y el `detail` como detalle desplegable; los datos no se pierden |
| `403` | Notificación «No tiene permiso para esta acción»; si es una pantalla entera, vista vacía con el mismo texto |
| `404` | Vista vacía con el hilo cortado y un enlace para volver |
| `500` | Notificación genérica con un botón para reintentar |

### Estados vacíos y de carga

- Carga de una vista: esqueletos con la forma del contenido, nunca una pantalla en blanco.
- Carga de una acción: el botón muestra el hilo animado y queda deshabilitado.
- Vacío: ilustración lineal con el hilo, una frase y la acción principal («Este ejemplar todavía no tiene planillo. Generar planillo»).

---

## 11. Tema claro y oscuro

| Comportamiento | Decisión |
|----------------|----------|
| Modos | Solo dos: **claro** y **oscuro**. No hay modo «sistema» |
| Control | Un único botón de ícono en la barra: muestra una luna en claro y un sol en oscuro, y cada clic alterna. `aria-label` «Cambiar a tema oscuro» o «Cambiar a tema claro», según el caso, y tooltip con el mismo texto |
| Valor inicial | En la primera visita se toma `prefers-color-scheme` **una sola vez** y se guarda como claro u oscuro. Desde ahí manda la elección del usuario; un cambio posterior del sistema operativo no la modifica |
| Persistencia | `localStorage`, clave `mypublish-color-scheme`, con valor `light` o `dark` |
| Sin parpadeo al cargar | Un script mínimo en `<head>` lee el valor guardado (o resuelve y guarda el inicial) y lo aplica antes de pintar. Como la CSP es estricta (D-C3), va como archivo propio (`/color-scheme.js`, `script-src 'self'`), no en línea |
| Transición | Al alternar, colores y fondos cambian en 200 ms (`base`); el ícono gira 90° y cruza de luna a sol. Con movimiento reducido el cambio es instantáneo |
| Qué cambia | Tokens semánticos y elevación (§6) |
| Qué **no** cambia | El papel de las miniaturas y la grilla, las fotos y artes (no se invierten), los colores elegidos por los usuarios (cambia solo su superficie tenue) |
| Aurora | Igual en los dos temas: está pensada para verse sobre índigo y sobre blanco |

El tema oscuro no es el claro invertido. Está diseñado para el turno noche de cierre: fondo índigo profundo en vez de negro (menos contraste agresivo en sesiones largas), texto `#EDEBFA` en vez de blanco puro y colores de estado más claros y menos saturados para que no vibren sobre el fondo.

---

## 12. Accesibilidad

Objetivo: **WCAG 2.2 nivel AA**.

- Contraste: texto ≥ 4.5:1 y controles ≥ 3:1. Los valores del §4.2 ya están medidos; un test los vigila (§14).
- El color nunca es la única señal: estados con ícono y texto; diffs con `+`/`−`; reservas con trama, contorno y nombre.
- Todo se puede hacer con teclado, incluido reordenar el planillo y ubicar avisos.
- Foco siempre visible (§4.2).
- Las áreas mínimas de toque y clic son de 24 × 24 px (WCAG 2.5.8).
- `lang` del documento según `users.language`; los textos pasan por i18n (D-C4).
- Las notificaciones usan regiones `aria-live`; los errores de campo se asocian con `aria-describedby`.

---

## 13. Implementación con Mantine

Si D-C2 se cierra con Mantine, el tema vive en `web/src/shared/ui/theme/`:

```text
shared/ui/theme/
├── palette.ts      # Escalas del §4.1 como tuplas de 10 colores
├── tokens.ts       # Tokens semánticos del §4.2 por esquema
├── theme.ts        # createTheme(...)
├── resolver.ts     # cssVariablesResolver: publica los --mp-* por esquema
└── color.ts        # tint, readableOn, ensureVisible (§4.4)
```

```ts
// theme.ts
import { createTheme } from "@mantine/core";
import { palette } from "./palette";

export const theme = createTheme({
  colors: {
    conecta: palette.conecta,
    fucsia: palette.fucsia,
    cielo: palette.cielo,
    sol: palette.sol,
    globo: palette.globo,
    alerta: palette.alerta,
    gray: palette.papel,
    dark: palette.tinta,
  },
  primaryColor: "conecta",
  primaryShade: { light: 6, dark: 5 },
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
  fontFamilyMonospace: '"JetBrains Mono", ui-monospace, monospace',
  headings: { fontFamily: "Newsreader, Georgia, serif", fontWeight: "600" },
  defaultRadius: "md",
  focusRing: "always",
});
```

```ts
// resolver.ts
import type { CSSVariablesResolver } from "@mantine/core";
import { tokens } from "./tokens";

const toVars = (values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [`--mp-${name}`, value]));

export const resolver: CSSVariablesResolver = () => ({
  variables: { "--mp-aurora": tokens.aurora },
  light: toVars(tokens.light),
  dark: toVars(tokens.dark),
});
```

```tsx
// app/providers.tsx
import { localStorageColorSchemeManager, MantineProvider } from "@mantine/core";

const colorSchemeManager = localStorageColorSchemeManager({ key: "mypublish-color-scheme" });

<MantineProvider
  theme={theme}
  cssVariablesResolver={resolver}
  colorSchemeManager={colorSchemeManager}
  defaultColorScheme="light" // fallback only: /color-scheme.js stores light or dark on the first visit
>
```

```tsx
// shared/ui/theme/ColorSchemeToggle.tsx
import { ActionIcon, Tooltip, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { IconMoon, IconSun } from "@tabler/icons-react";

export function ColorSchemeToggle() {
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light");
  const next = scheme === "light" ? "dark" : "light";
  const label = next === "dark" ? "Switch to dark theme" : "Switch to light theme"; // i18n key in the app

  return (
    <Tooltip label={label}>
      <ActionIcon variant="subtle" color="gray" size="lg" aria-label={label} onClick={() => setColorScheme(next)}>
        {scheme === "light" ? <IconMoon size={18} stroke={1.5} /> : <IconSun size={18} stroke={1.5} />}
      </ActionIcon>
    </Tooltip>
  );
}
```

```js
// public/color-scheme.js — loaded in <head>, before the app
(() => {
  const key = "mypublish-color-scheme";
  let scheme = localStorage.getItem(key);
  if (scheme !== "light" && scheme !== "dark") {
    scheme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    localStorage.setItem(key, scheme);
  }
  document.documentElement.setAttribute("data-mantine-color-scheme", scheme);
})();
```

Notas:

- La escala `tinta` reemplaza a `dark` de Mantine, en el orden que Mantine espera (0 = texto, 7 = fondo); la escala `papel` reemplaza a `gray`.
- Los componentes de las features usan los tokens `--mp-*` o las props de Mantine (`color="conecta"`), nunca hex sueltos. ESLint bloquea literales `#RRGGBB` fuera de `shared/ui/theme/`.
- Si D-C2 se cierra con shadcn/ui, los mismos `tokens.ts` se publican como variables CSS de Tailwind: el documento no cambia, solo el §13.

---

## 14. Verificación

| Qué | Cómo |
|-----|------|
| Contraste de los tokens | Test unitario que recorre `tokens.ts` y exige los mínimos del §12 para cada par texto/superficie en los dos esquemas |
| Utilidades de color | Tests de `readableOn` y `ensureVisible` con los colores por defecto del API y con extremos (`#FFFF00`, `#000000`) |
| Sin hex sueltos | Regla de ESLint del §13 |
| Temas | Capturas de Playwright de login, planillo, editor y una tabla en claro y oscuro; se comparan entre versiones |
| Sin parpadeo | Test de Playwright que carga con `colorScheme: "dark"` y comprueba el atributo de esquema antes del primer pintado |
| Botón de tema | Tests del componente: alterna claro ↔ oscuro, cambia ícono y `aria-label`, guarda `light`/`dark`; la primera visita toma el esquema del sistema y un cambio posterior del sistema no pisa la elección |
| Teclado | Test de Playwright que reordena una página del planillo solo con teclado |

---

## 15. Decisiones abiertas del diseño

| # | Decisión | Recomendación |
|---|----------|---------------|
| D-D1 | Valores exactos de la paleta | Confirmar con el manual de marca de la organización; si difieren, se ajustan solo las escalas del §4.1 y se vuelve a correr el test de contraste |
| D-D2 | Logo de la aplicación | Monograma «MP» isométrico (§8) hasta que la organización defina uno |
| D-D3 | Preferencia de tema en el servidor | MVP: `localStorage`. Si se quiere que el tema siga al usuario entre equipos, agregar `color_scheme` a las preferencias de `PATCH /users/me` (cambio en F01) |
| D-D4 | Umbrales de urgencia del cierre | 2 h y 30 min (§4.5), a validar con las redacciones; idealmente configurables por marca más adelante |
