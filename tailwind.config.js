/**
 * Paleta portada del globals.css de la web. Allá los tokens eran variables CSS en OKLCH;
 * acá van sus equivalentes sRGB ya calculados, porque Android no resuelve OKLCH.
 * Son los mismos valores que verificamos con el análisis de contraste WCAG.
 *
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  // Por clase y no por media query: con "media" (el default), NativeWind bloquea cualquier
  // intento de fijar el esquema desde código y en web eso tira
  // "Cannot manually set color scheme". La paleta de FlexWi es una sola, así que esto no
  // cambia nada visual — sólo saca el candado.
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: "#FBFAF7", // papel cálido: despega la tarjeta blanca
        foreground: "#131319",
        card: "#FFFFFF",
        "card-foreground": "#131319",
        primary: "#4749B7", // 7.23:1 sobre blanco
        "primary-foreground": "#FFFFFF",
        secondary: "#F3F2F5",
        "secondary-foreground": "#2C2A33",
        muted: "#F4F3F0",
        "muted-foreground": "#6B6975",
        accent: "#EEEDFA",
        "accent-foreground": "#3A3894",
        destructive: "#D01A34",
        "destructive-foreground": "#FFFFFF",
        success: "#007E48",
        // Texto sobre tinte success/15 — oscuro, no blanco (el bug 1.23:1 que arreglamos en web).
        "success-foreground": "#005730",
        warning: "#C77000",
        "warning-foreground": "#733E00",
        border: "#E5E2DB",
        input: "#DCD8D0",
        ring: "#4749B7",
      },
      borderRadius: {
        // Disciplina de radios: la web tenía 5 valores compitiendo; acá 3 + full.
        sm: "10px",
        DEFAULT: "14px",
        lg: "14px",
        xl: "18px",
        "2xl": "22px",
      },
    },
  },
  plugins: [],
};
