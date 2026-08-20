# FlexWi — app en React Native (iOS · Android · Web)

Cliente de FlexWi, el marketplace de tres lados: **dueños** alquilan capacidad ociosa,
**profesionales** independientes alquilan esos espacios para atender, y **clientes** reservan
turno con un profesional.

Un solo código para las tres plataformas. Habla con el mismo backend NestJS (`flexwi-backend`).
No hay lógica de negocio acá: la triangulación de agendas, el anti-double-booking y el dinero
viven en el servidor.

---

## Stack

| Pieza | Elección | Por qué |
|---|---|---|
| Runtime | **Expo SDK 54** | Es la última versión que soporta el Expo Go del iPhone de prueba. Subir de SDK deja el teléfono afuera. |
| Navegación | **Expo Router 6** | Rutas por archivo, igual que el App Router de Next. El mapa mental de la web se traslada casi 1:1. |
| Estilos | **NativeWind 4.2.6** | Mismas clases de Tailwind que la web. La v5 está en preview y no resuelve `nativewind/jsx-runtime`. |
| Datos | **TanStack Query** | Portado tal cual de la web: mismas `queryKey`, mismo caché, mismos `invalidate`. |
| Sesión | **expo-secure-store** | El token va al llavero del sistema, no a un storage en claro. |
| Mapas | **react-native-maps** | Apple Maps en iOS, Google en Android. Reemplaza a Leaflet. |
| Íconos | **lucide-react-native** | Mismo set que la web. |

---

## Cómo correrlo

```bash
npm install
```

El teléfono y la PC tienen que estar **en la misma red**. `localhost` desde el celular apunta
al propio celular, así que la URL del backend va por IP de red en `.env`:

```
EXPO_PUBLIC_API_URL=http://192.168.0.13:3000
```

Esa IP cambia cuando cambiás de red. Para verla: `ipconfig` (Windows) / `ifconfig` (macOS).
Después hay que agregarla a `CORS_ORIGINS` en el `.env` del backend, o el navegador/cliente
recibe 403.

```bash
npx expo start
```

Escaneá el QR con Expo Go. El backend tiene que estar corriendo (`npm run start:dev`) y
Postgres arriba (`docker start flexwi-postgres`).

### Web

El mismo comando sirve la versión web en `http://localhost:8081` (tecla `w` para abrirla).
Es la misma app, no una versión recortada: mismas pantallas, misma navegación, mismos datos.

Tres módulos son nativos y tienen su reemplazo por extensión `.web`, que Metro elige solo:

| Nativo | En web | Archivo |
|---|---|---|
| `expo-secure-store` (Keychain / Keystore) | `localStorage` | `lib/api/token-store.web.ts` |
| `react-native-maps` (Apple / Google Maps) | Leaflet + OpenStreetMap desde CDN | `components/map/*.web.tsx` |
| `expo-notifications` (push por FCM) | no aplica — se apaga solo | `lib/push.ts` |

En pantallas anchas la app se encuadra en una columna del ancho de un teléfono
(`components/web-frame.tsx`). Toda la interfaz está diseñada para el pulgar: estirada a
1920px no se rompe, pero se ve mal.

---

## Mapa de la app

La navegación se arma en dos niveles por rol: una **pila** que contiene un grupo de **tabs**.

```
app/
├── _layout.tsx              Providers: Query · Auth · Toast · Push · Gestos
├── index.tsx                Redirección por rol activo
├── login · register · forgot-password · reset-password · verify-email
├── pro/[slug].tsx           Perfil público del profesional (+ reserva)
│
├── (client)/
│   ├── (tabs)/              Inicio · Explorar · Mis turnos · Favoritos · Premios
│   ├── appointment/[id]     Detalle del turno: aceptar/rechazar lugar, reseñar
│   ├── profile · notifications
│
├── (professional)/
│   ├── (tabs)/              Inicio · Turnos · Buscar lugar · Mis bloques · Mi perfil
│   ├── appointment/[id]     Elegir dónde atender (locales ordenados por cercanía al cliente)
│   ├── reviews · rewards · promotions · analytics · documents · notifications
│
└── (owner)/
    ├── (tabs)/              Inicio · Locales · Reservas · Promos · Mi cuenta
    ├── venue/new            Alta guiada en 3 pasos → un solo POST /venues/full
    ├── venue/[id]/          Detalle del local y de cada espacio
    └── analytics · documents · notifications
```

**Por qué pila + tabs y no tabs sueltas:** las pantallas de detalle (un turno, el alta de un
local) tienen que ocupar todo el alto y volverse con el gesto de atrás. Como tabs quedarían
con la barra inferior tapando las acciones.

El panel de **admin** no se porta: son diez pantallas de tablas y auditoría, trabajo de
escritorio.

---

## El flujo con reloj

La reserva es a contrarreloj en dos tramos, y la interfaz lo hace explícito con un anillo que
se vacía (`components/ui/countdown.tsx`). El color acompaña la urgencia: primario, ámbar en el
último cuarto, rojo en el último minuto.

1. **El cliente pide turno.** Elige profesional, servicios y horario exacto. Su horario ya
   queda tomado.
2. **El profesional tiene una ventana para elegir el lugar** (`proResponseDeadline`). Ve
   *"¿Dónde lo atendés?"* con los locales ordenados por cercanía **al cliente**, y en cada uno
   lo que le cuesta el alquiler por ese bloque — la decisión es plata contra distancia.
3. **El cliente tiene 15 minutos para aceptar** (`clientResponseDeadline`). Ve el lugar con la
   distancia, hasta qué hora, y *Cómo llegar*. Puede aceptar, pedir otro lugar, o cancelar.
4. **Confirmado.** Aparece el código que muestra al llegar, y un botón *"Ya llegué"* que le
   avisa al profesional.

Cuando un contador llega a cero la pantalla no adivina: vuelve a pedirle el turno al servidor,
que es el único que sabe si venció, si se liberó el lugar o si ya se canceló.

Dos endpoints se agregaron al backend para cerrar el flujo:
`POST /appointments/:id/cancel` (cliente o profesional; libera el hold del espacio) y
`POST /appointments/:id/arrived` (queda en `AuditLog` y notifica al profesional).

---

## Qué se portó tal cual y qué hubo que rehacer

**Copiado sin cambios** — `src/lib/api/*` (cliente axios, tipos, endpoints), `format.ts`,
`validation.ts`, `utils.ts`. El contrato con el backend es idéntico, así que no había motivo
para tocarlo.

**Reescrito, porque el equivalente web no existe en RN:**

| Web | Móvil | Motivo |
|---|---|---|
| `localStorage` | `expo-secure-store` + caché en memoria | SecureStore es asíncrono y el interceptor de axios necesita leer el token de forma síncrona. Se hidrata una vez al arrancar. |
| `navigator.geolocation` | `expo-location` | Misma interfaz (`status/coords/request/isFallback`) para no tocar las pantallas. |
| `<Dialog>` de shadcn | `Sheet` (hoja inferior) | Un diálogo centrado queda lejos del pulgar y el teclado lo tapa. |
| `<Select>` con menú flotante | `Select` que abre una hoja | Los menús flotantes se cortan contra los bordes de una pantalla chica. |
| `<input type="time">` | `TimeField` de dos columnas | No hay formato inválido posible; los minutos van de a 15 porque el backend trabaja en bloques de 15. |
| `<input type="date">` | `DayStrip` (14 días) y `Calendar` (mes) | Un toque para lo cercano, calendario sólo cuando la fecha está lejos. |
| `sonner` | `ToastProvider` + `toast.*` | Se mantuvo la forma `toast.success(...)` para no reescribir cada `onSuccess`. |
| `recharts` | `BarChart` / `DemandHeatmap` con vistas | Barras horizontales: en 375px las etiquetas de un gráfico vertical se pisan. |
| Leaflet + tiles OSM | `react-native-maps` | Mapa nativo, sin descargar tiles. Los pines muestran el precio, que es lo que se compara. Lo usan los dos lados: el cliente para encontrar profesionales, el profesional para encontrar espacios. |
| Campos de latitud/longitud | `LocationPicker` (pin en el mapa) | Nadie sabe su latitud de memoria. Y depender sólo del GPS dejaba sin publicar a quien negara el permiso; tocar el mapa siempre funciona, y adentro de un edificio es más preciso. |
| `<img>` + `<input type=file>` | `expo-image` + `expo-document-picker` | El KYC sube directo al storage privado con la URL firmada; el archivo no pasa por nuestro servidor. |

---

## Decisiones de diseño que se sostienen acá

- **Paleta en sRGB, no OKLCH.** Android no resuelve OKLCH; `tailwind.config.js` tiene los
  equivalentes ya calculados de los mismos tokens de la web, incluidos los `-foreground`
  oscuros que arreglaron el contraste 1.23:1 de los chips de estado.
- **Escala tipográfica de 6 pasos** (30 → 22 → 17 → 15 → 13 → 11.5) en `global.css`, expuesta
  por `variant` en `<Text>`, porque en RN todo es `<Text>` y no hay etiquetas semánticas.
- **Alturas táctiles**: botones 44/52, campos 48, filas de lista 44 mínimo. En web el mínimo
  era 40.
- **Flexi**, la mascota, es un pin de mapa con cara: el mismo dibujo hace de marcador y de
  personaje. `occupied` llena la ventanita = espacio tomado.

---

## Trampas encontradas (para no volver a pisarlas)

1. **`Pressable` + NativeWind**: `className` no admite la forma de función `({pressed}) => …`.
   El feedback de presión va por `style`.
2. **Sombras**: las tres plataformas piden cosas distintas — iOS las props `shadow*`, Android
   `elevation`, y react-native-web deprecó `shadow*` a favor de `boxShadow`. Se calculan de un
   único juego de parámetros en `lib/theme.ts`; nunca a mano en un componente.
3. **`textAlignVertical="top"`** es obligatorio en los `TextInput` multilínea de Android.
4. **`node_modules` corrupto** tras varios cambios de dependencias da
   `TypeError: Cannot read properties of undefined (reading 'transformFile')`. Se arregla con
   `rm -rf node_modules package-lock.json && npm install`, no tocando la config de Metro.
5. **Config plugins**: `expo-status-bar` y `expo-image` NO son plugins en SDK 54; listarlos en
   `app.json` tira `PluginError`.
6. **Versión de Expo Go**: el proyecto tiene que estar en el mismo SDK que la app instalada en
   el teléfono, si no aparece "Project is incompatible with this version of Expo Go".
7. **`darkMode` en web**: con el default (`media`), NativeWind bloquea cualquier intento de
   fijar el esquema y en el navegador tira `Cannot manually set color scheme`. Va
   `darkMode: "class"` en `tailwind.config.js`; la paleta es una sola, así que no cambia nada
   visual.
8. **`pointerEvents` y `useNativeDriver`**: la prop `pointerEvents` quedó deprecada (va en el
   estilo) y en web no existe el módulo de animaciones nativo, así que `useNativeDriver` tiene
   que ser `Platform.OS !== "web"`.
9. **El idioma del documento web.** El HTML que genera Expo Router declara `lang="en"`.
   Chrome veía una página "en inglés" llena de español y la traducía sola: "19 ago" se volvía
   "Hace 19 años" (leía *ago* como el inglés), el día "Vie" pasaba a "Rivalizar" (*to vie*), y
   el voseo se convertía en "usted". Se arregla en `lib/web-styles.web.ts`, que fija
   `lang="es-AR"` + `notranslate`. **No** sirve `app/+html.tsx`: ese archivo sólo se aplica al
   render estático, y esta app es una SPA (`web.output: "single"`).
10. **`Modal` se monta fuera del árbol de la app.** En react-native-web va a la raíz del
    documento, así que ignora el marco de 460px y en un monitor la hoja se estiraba a 1900px.
    El tope va en la hoja misma (`ui/sheet.tsx`), no en el marco.
11. **Botones anidados.** Un `Pressable` dentro de un `PressableCard` produce `<button>`
    adentro de `<button>`, que es HTML inválido y rompe el árbol. Las acciones secundarias van
    superpuestas como hermanas, no adentro.
12. **Acentos en la búsqueda.** `contains` de Prisma con `mode: "insensitive"` ignora
    mayúsculas pero no tildes: "barberia" no encontraba "Barbería". Se resuelve con la
    extensión `unaccent` de Postgres (migración `20260819200000_unaccent_search`) y una
    consulta cruda que normaliza los dos lados.

---

## Estado y lo que falta

Verificado: `npx tsc --noEmit` sin errores, `npx expo-doctor` 18/18, y el bundle completo
compila para **iOS, Android y web** (3771 módulos, sin conflictos de ruta). La versión web se
recorrió a mano: login contra el backend real, home del cliente, perfil público con la hoja de
reserva, buscador de espacios con el mapa y sus pines de precio, cambio de rol, y el alta de
local completa de punta a punta.

Pendiente, y **no depende de esta app** sino del backend o de la distribución:

- **Pagos.** Nadie paga todavía: la capa `PaymentProvider` existe pero el flujo de
  autorización/captura no está conectado. Afecta igual a web y móvil.
- **Ventana de check-in.** El backend no valida que el check-in caiga dentro del bloque.
- **Push reales.** El código está (`lib/push.ts` + `PushGate`), pero Expo Go no recibe push
  remotas desde el SDK 53: hace falta un development build con las credenciales de Firebase.
- **Ícono y splash propios.** Hoy son los de Expo; falta exportar a PNG el Flexi del logo.
- **Distribución.** EAS Build + backend desplegado para dejar de depender de la IP de red.
