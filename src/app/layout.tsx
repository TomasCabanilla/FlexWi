import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

// Plus Jakarta Sans: geométrica pero con terminaciones redondeadas — se lee amigable en
// tamaños chicos (mobile) sin verse infantil. Es la línea de Airbnb/Uber sin usar sus fuentes.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "FlexWi — Reservá con tu profesional, donde estés",
  description:
    "Encontrá profesionales cerca tuyo y reservá turno en minutos. Espacios flexibles para dueños y profesionales independientes.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  // Evita el zoom automático de iOS al enfocar inputs, sin bloquear el pinch-zoom del usuario.
  maximumScale: 5,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" suppressHydrationWarning className={`${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
