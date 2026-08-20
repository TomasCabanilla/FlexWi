import { colors } from "./theme";

/**
 * Afinado de la versión web.
 *
 * react-native-web traduce cada `Pressable` a un `div`, y un div no es clickeable a los ojos
 * del usuario: no cambia el cursor, no tiene hover y el navegador le pone un anillo de foco
 * cuadrado que rompe los bordes redondeados. En un teléfono nada de eso importa —no hay
 * mouse— pero en escritorio hace que la interfaz se sienta muerta.
 *
 * Se inyecta como hoja de estilos y no componente por componente para que valga para los
 * ~200 pulsables de la app sin tocar ninguno.
 */
const CSS = `
  [role="button"],
  [role="tab"],
  [role="link"],
  [role="checkbox"],
  [role="switch"],
  [role="radio"],
  [role="progressbar"] + [role="button"] {
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: opacity 120ms ease, background-color 120ms ease, transform 120ms ease;
  }

  [role="button"]:active,
  [role="tab"]:active {
    transform: scale(0.985);
  }

  /* Un control deshabilitado no debe ofrecer la mano: el cursor lo dice antes del clic. */
  [aria-disabled="true"],
  [role="button"][disabled],
  button:disabled {
    cursor: not-allowed;
    transform: none;
  }

  /* El foco por teclado sí se muestra; el foco por clic no, que es lo que ensucia. */
  :focus:not(:focus-visible) { outline: none; }
  :focus-visible {
    outline: 2px solid ${colors.primary};
    outline-offset: 2px;
    border-radius: 12px;
  }

  input, textarea { outline: none; }
  input:focus-visible, textarea:focus-visible { outline: none; box-shadow: 0 0 0 3px ${colors.primary}33; }

  /* Scrollbars finas: las listas horizontales de chips no deben mostrar una barra gorda. */
  ::-webkit-scrollbar { width: 10px; height: 10px; }
  ::-webkit-scrollbar-thumb { background: #DCD8D0; border-radius: 999px; border: 3px solid transparent; background-clip: content-box; }
  ::-webkit-scrollbar-thumb:hover { background: #C4BFB5; background-clip: content-box; }
  ::-webkit-scrollbar-track { background: transparent; }

  /* El texto de la interfaz no se selecciona al arrastrar; el contenido del usuario sí. */
  [role="button"], [role="tab"], [role="heading"] { user-select: none; }

  html, body, #root { height: 100%; }
  body { overscroll-behavior: none; }
`;

let installed = false;

/**
 * Declara el idioma real del documento y desactiva la traducción automática.
 *
 * Sin esto la app estaba rota de una forma difícil de creer: el HTML que genera Expo Router
 * dice `lang="en"`, así que Chrome veía una página "en inglés" llena de español y la
 * traducía sola. El resultado en pantalla era "19 ago" → "Hace 19 años" (leía "ago" como el
 * inglés "hace"), el día "Vie" → "Rivalizar" (del verbo inglés "to vie"), y el voseo
 * convertido a "usted". Fechas, días y nombres propios quedaban corrompidos.
 *
 * `notranslate` es deliberado: en una interfaz, traducir un horario o un código de
 * confirmación no es traducir, es romper el dato.
 *
 * Va acá y no en un `app/+html.tsx` porque ese archivo sólo se aplica al render estático, y
 * esta app es una SPA (`web.output: "single"`).
 */
function declareLanguage(): void {
  const html = document.documentElement;
  html.setAttribute("lang", "es-AR");
  html.setAttribute("translate", "no");
  html.classList.add("notranslate");

  if (!document.querySelector('meta[name="google"][content="notranslate"]')) {
    const meta = document.createElement("meta");
    meta.name = "google";
    meta.content = "notranslate";
    document.head.appendChild(meta);
  }
}

export function installWebStyles(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;

  declareLanguage();

  const style = document.createElement("style");
  style.dataset.flexwi = "web-polish";
  style.textContent = CSS;
  document.head.appendChild(style);
}
