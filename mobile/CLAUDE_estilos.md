# CLAUDE_estilos.md — Guía de diseño y UI/UX de FlexWi Mobile

Este archivo es de cumplimiento obligatorio para cualquier trabajo de diseño/UI en
`flexwi-mobile` (Expo/React Native, corre en iOS, Android y Web). Complementa a
`HANDOFF_CLAUDE.md` (contexto y estado del proyecto) — este archivo es sólo sobre **cómo
se ve y se comporta la interfaz**.

Reescribe la versión que pegó el usuario, ajustada a lo que **ya existe en el código**: la
app ya tiene un sistema de diseño con tokens propios, verificados por contraste WCAG, y una
librería de componentes (`src/components/ui/*`). Las reglas de acá usan esos tokens reales,
no clases genéricas de Tailwind (`slate-200`, `indigo-500`, etc.) que no existen en este
proyecto — usar esas clases directamente rompería la paleta ya calibrada.

## 1. Misión y nivel de calidad

La app tiene que verse como un producto comercial maduro — Airbnb, Fresha, Booking, Uber,
Didi, Despegar son la vara de comparación explícita del usuario. Prohibido:
- Vistas planas, vacías o con aspecto de demo/prototipo.
- Colores fuera de la paleta de tokens (ver sección 2) — nada de indigo/slate genérico de
  Tailwind, azules saturados default, ni negro puro.
- Pantallas en blanco mientras cargan datos (usar `Skeleton`, ya existe en
  `src/components/ui/skeleton.tsx`).

Identidad: marketplace de tres lados de subalquiler de espacios flexibles (peluquerías,
barberías, estética, consultorios). La interfaz debe transmitir limpieza, profesionalismo,
modernidad y agilidad.

## 2. Sistema de diseño real (no inventar tokens nuevos)

**Los colores YA están definidos y verificados por contraste WCAG** en
`tailwind.config.js` + `src/lib/theme.ts`. Usar SIEMPRE estos nombres semánticos —
`bg-background`, `bg-card`, `text-foreground`, `border-border`, etc. — nunca hardcodear un
hex nuevo ni usar una paleta de Tailwind por defecto (`slate-*`, `indigo-*`, `gray-*`).

| Token | Valor | Uso |
|---|---|---|
| `background` | `#FBFAF7` | Fondo de pantalla — papel cálido, **nunca** blanco puro (`#FFFFFF`) de fondo general |
| `card` | `#FFFFFF` | Superficie de tarjetas — siempre con `border-border` + sombra, nunca sola |
| `foreground` | `#131319` | Texto principal |
| `primary` | `#4749B7` | Acento violeta/índigo — CTA, links, estados activos (7.23:1 sobre blanco) |
| `accent` / `accent-foreground` | `#EEEDFA` / `#3A3894` | Fondos tenues de selección (categoría activa, chip activo) |
| `muted` / `muted-foreground` | `#F4F3F0` / `#6B6975` | Texto secundario, fondos neutros |
| `success` / `success-foreground` | `#007E48` / `#005730` | Badges de estado positivo — texto oscuro, no blanco, sobre tinte |
| `warning` / `warning-foreground` | `#C77000` / `#733E00` | Badges de estado en curso/pendiente |
| `destructive` | `#D01A34` | Acciones destructivas, errores |
| `border` / `input` | `#E5E2DB` / `#DCD8D0` | Bordes de tarjetas e inputs |

Si una pantalla necesita un color que no está en esta tabla, **no inventarlo ad-hoc** —
extender `tailwind.config.js`/`theme.ts` primero, para que quede disponible para todo el
resto de la app (esto es lo que evita que la paleta se desalinee, como ya pasó una vez en
la versión web de este mismo proyecto).

**Tipografía**: usar el componente `Text` (`src/components/ui/text.tsx`) con sus
`variant`s existentes (`display`, `title`, `heading`, `body`, `label`) en vez de estilos
sueltos. Títulos principales van en `display`/`title` (weight alto, tracking ajustado);
subtítulos y metadatos en `label muted`.

**Bordes y radio** — la escala ya está fijada en `tailwind.config.js`, no usar valores
sueltos:
- `rounded-2xl` (22px) — tarjetas, sheets, contenedores grandes.
- `rounded-xl` (18px) — inputs, botones, chips de categoría.
- `rounded-full` — avatares, íconos circulares, pills de estado.

**Sombras — NUNCA usar clases `shadow-sm`/`shadow-md` de Tailwind.** En Android esas
clases CSS no hacen nada (ya está documentado en `card.tsx`); en iOS/web tampoco
convergen. Usar siempre los helpers de `src/lib/theme.ts`: `cardShadow` (tarjetas),
`floatShadow` (barras de acción fijas al pie), `toastShadow` (elementos flotantes: avisos,
pines de mapa), `segmentShadow` (pastilla activa de un control segmentado). Si hace falta
una sombra nueva, agregarla ahí con la fábrica `shadow()`, no declararla inline.

## 3. Reglas por tipo de pantalla/componente

### A. Estructura de pantalla, safe areas y scroll
- Toda pantalla usa el wrapper `Screen`/`ScreenScroll` de `src/components/shared/screen.tsx`
  — ya resuelven safe-area insets (`useSafeAreaInsets`) y padding horizontal consistente.
  No envolver pantallas nuevas en un `View`/`ScrollView` crudo cuando ya existe este
  wrapper.
- Padding horizontal estándar de contenido: `px-4` (definido dentro del wrapper — no
  duplicarlo pantalla por pantalla).
- Cualquier barra de acción fija al pie (footer de un `Sheet`, CTA flotante) debe respetar
  `insets.bottom` — ver el patrón ya usado en `src/components/ui/sheet.tsx`.

### B. Header y saludo
- El patrón ya usado en Home cliente (`app/(client)/(tabs)/index.tsx`) es el de
  referencia: saludo personalizado (`Text variant="display"`) + subtítulo `muted`. Si se
  agrega avatar, usar `src/components/ui/avatar.tsx` con borde (`border-border`).
- `TopBar` (`src/components/shared/top-bar.tsx`) es el componente existente para
  navegación superior — extenderlo ahí (badge de notificaciones, etc.) en vez de crear un
  header nuevo por pantalla.

### C. Buscador
- El patrón de referencia es el buscador-pill de Home cliente: `Pressable` con
  `cardShadow`, ícono `Search` de `lucide-react-native`, texto de dos líneas (acción +
  ejemplo de categorías), `rounded-full`, `border-border`. No usar un `TextInput` plano
  como punto de entrada a la búsqueda — el patrón ya validado es navegar a `explore` desde
  un elemento elevado, no escribir en el home.
- Si se agrega un botón de filtros, usar el ícono `SlidersHorizontal` de lucide, mismo
  tratamiento de superficie (`bg-card`, `border-border`, `cardShadow`).

### D. Categorías
- Ya implementado en `src/components/client/category-icon.ts` +
  `app/(client)/(tabs)/index.tsx`: ícono dentro de `size-14 rounded-2xl bg-accent`, label
  debajo (`Text variant="label"`, `font-medium`). Al seleccionar/activar, el fondo pasa a
  `bg-accent` con ícono en `accent-foreground` (ya son los tokens de "seleccionado" —
  reusar, no inventar un gradient nuevo).
- Feedback táctil: `style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}` es el
  patrón ya usado (no hay soporte nativo de `active:scale-95` de Tailwind web en RN — el
  equivalente real es este patrón de opacity, o un `Animated.spring` puntual si hace falta
  más impacto, evaluando primero si vale la complejidad frente al problema ya vivido con
  animaciones en `Sheet`).

### E. Tarjetas de turno (negociación de lugar)
Ya existe el patrón — `VenueCard` (`src/components/shared/venue-card.tsx`),
`StatusBadge`/`appointmentMeta` (`src/components/shared/status-badge.tsx`), `Countdown`
(`src/components/ui/countdown.tsx`). Toda tarjeta de turno debe tener:
- Nombre del profesional/local + foto si existe.
- `StatusBadge` con el estado real de `Appointment.status` (`REQUESTED`,
  `LOCATION_PROPOSED`, `CONFIRMED`, etc.) — el mapeo de color por estado ya está en
  `appointmentMeta`, no crear badges de estado nuevos por pantalla.
- Fecha/hora en un bloque con ícono (`Clock`/`Calendar` de lucide).
- CTA principal con `Button` (`variant="default"` o `"accent"`), nunca un `Pressable`
  suelto sin pasar por el componente `Button`.

### F. Tarjetas de locación/espacio ("cerca tuyo")
Patrón de referencia: `ProCard` (`src/components/client/pro-card.tsx`).
- Imagen con aspect ratio fijo (`aspect-[4/3]`), nunca alto libre.
- Chip de distancia flotante sobre la imagen: fondo oscuro semitransparente
  (`bg-foreground/60` — usar el token `foreground` con alfa, no `black/60` a secas, para
  quedar coherente si el tema cambia) + texto blanco.
- Precio: usar `formatPricePin` (ya existe, ver `HANDOFF_CLAUDE.md` sección 9 bug #4) —
  nunca notación compacta de `Intl.NumberFormat`, pierde precisión entre valores cercanos.
- Rating con `StarRating` (`src/components/shared/star-rating.tsx`), no íconos sueltos.
- Botón de favorito flotante (corazón) sobre la esquina de la imagen, si la pantalla tiene
  favoritos — usar `toastShadow` para que se despegue de la foto.

### G. Estados vacíos y de carga
- **Prohibidas las pantallas en blanco durante carga.** Usar `Skeleton`
  (`src/components/ui/skeleton.tsx`, ya soporta `animate-pulse` vía NativeWind) con la
  misma geometría que el contenido real (mismo aspect-ratio, mismo alto) — el patrón ya
  usado en el carrusel de "Cerca tuyo" de Home cliente es la referencia.
- **Estados vacíos**: usar `EmptyState` (`src/components/shared/empty-state.tsx`, ya
  existe) — ícono + texto + CTA primario. No dejar una lista vacía sin explicación ni
  salida.

## 4. Instrucciones de comportamiento para Claude Code

Cuando se pida diseñar o corregir una pantalla/componente:
1. **No tocar lógica de backend ni de negocio funcional** — esto es solo sobre JSX/TSX,
   estilos y componentes visuales.
2. **Reusar los componentes de `src/components/ui/*` y `src/components/shared/*` que ya
   existen** antes de crear uno nuevo — este proyecto ya tiene `Button`, `Card`/
   `PressableCard`, `Sheet`, `Skeleton`, `StatusBadge`, `Countdown`, `VenueCard`, `ProCard`,
   `EmptyState`, `StarRating`, `Avatar`, etc. Duplicar uno de estos en una pantalla nueva
   es un error, no una opción de diseño.
3. Aplicar NativeWind (`className`) con los **tokens semánticos** de la tabla de la
   sección 2 — nunca clases de color/sombra que no existan en `tailwind.config.js`.
4. Para íconos, usar `lucide-react-native` (ya es la librería en uso en todo el proyecto)
   con el color correspondiente de `colors` (`src/lib/theme.ts`), no un hex suelto.
5. Verificar el resultado en las **tres plataformas** cuando el cambio afecte layout,
   sombras o gestos — lo que se ve bien en iOS puede no verse igual en Android
   (`elevation` vs `shadow*`) ni en web (`boxShadow`, cursor, hover). El helper `shadow()`
   de `theme.ts` ya resuelve esto; si se agrega una sombra nueva, pasar por ahí.
6. Antes de rediseñar una pantalla, revisar `HANDOFF_CLAUDE.md` sección 6 para ver si ya
   hay un patrón de referencia recién validado (ej. Home cliente/profesional) y replicar
   esa estructura en vez de inventar una nueva desde cero — la consistencia entre
   pantallas es parte del criterio de calidad del usuario.
7. Nunca depender de que el usuario compense manualmente un bug de layout (zoom del
   navegador, scroll forzado, etc.) — si hace falta eso, el diseño no está terminado.
