import { cn } from "@/lib/utils";

/**
 * Flexi — la mascota de FlexWi.
 *
 * Es un pin de mapa con cara. El pin es el símbolo universal de "un lugar", y la app es
 * exactamente eso: encontrar un lugar donde trabajar o donde te atiendan. La "ventanita"
 * que todo pin tiene es donde vive la cara, así que la mascota y el ícono funcional son la
 * misma pieza — Flexi no decora, hace de marcador en el mapa.
 *
 * `occupied` llena la ventanita = espacio tomado; vacía = libre. El estado del personaje es
 * el estado del negocio, no un adorno.
 */
export type FlexiMood = "hola" | "duerme" | "busca" | "festeja" | "piensa";

export function Flexi({
  mood = "hola",
  occupied = false,
  className,
  title,
}: {
  mood?: FlexiMood;
  occupied?: boolean;
  className?: string;
  /** Si se pasa, deja de ser decorativo y se anuncia a lectores de pantalla. */
  title?: string;
}) {
  // El cuerpo siempre toma `currentColor`. La cara invierte según esté libre u ocupado.
  const face = occupied ? "currentColor" : "var(--flexi-face, #fff)";
  const ink = occupied ? "var(--flexi-face, #fff)" : "currentColor";

  const stroke = {
    stroke: ink,
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };

  return (
    <svg
      viewBox="0 0 32 40"
      className={cn("flexi", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      fill="none"
    >
      {/* Cuerpo: gota de pin. Termina en punta porque señala un lugar real en el mapa. */}
      <path
        d="M16 39.2S3.2 23.6 3.2 15.4a12.8 12.8 0 1 1 25.6 0c0 8.2-12.8 23.8-12.8 23.8Z"
        fill="currentColor"
      />

      {/* La ventanita del pin = la cara. Llena cuando el espacio está tomado. */}
      <circle cx="16" cy="15" r="8.6" fill={face} opacity={occupied ? 0.42 : 1} />

      {mood === "hola" ? (
        <>
          <circle cx="12.6" cy="13.4" r="1.75" fill={ink} />
          <circle cx="19.4" cy="13.4" r="1.75" fill={ink} />
          <path d="M12.7 17c1 1.5 2.1 2.2 3.3 2.2s2.3-.7 3.3-2.2" {...stroke} />
        </>
      ) : null}

      {mood === "duerme" ? (
        <>
          <path d="M11 13.1c.5.9 1.1 1.4 1.7 1.4s1.2-.5 1.7-1.4" {...stroke} />
          <path d="M17.6 13.1c.5.9 1.1 1.4 1.7 1.4s1.2-.5 1.7-1.4" {...stroke} />
          <path d="M14.5 18h3" {...stroke} />
        </>
      ) : null}

      {mood === "busca" ? (
        <>
          {/* Mirando al costado: "buscamos y no encontramos nada". */}
          <circle cx="13.7" cy="13.4" r="1.75" fill={ink} />
          <circle cx="20.3" cy="13.4" r="1.75" fill={ink} />
          <path d="M13.9 18.2c.9-.8 2-1.1 3-.9" {...stroke} />
        </>
      ) : null}

      {mood === "festeja" ? (
        <>
          <path d="M11 14c.5-1 1.1-1.6 1.7-1.6s1.2.6 1.7 1.6" {...stroke} />
          <path d="M17.6 14c.5-1 1.1-1.6 1.7-1.6s1.2.6 1.7 1.6" {...stroke} />
          <path d="M12.2 16.6c1.1 2.1 2.4 3.1 3.8 3.1s2.7-1 3.8-3.1" {...stroke} />
        </>
      ) : null}

      {mood === "piensa" ? (
        <>
          <circle cx="12.6" cy="13.4" r="1.75" fill={ink} />
          <path d="M18 13.4h2.9" {...stroke} />
          <path d="M13.7 17.9c1.2-.6 2.5-.6 3.7 0" {...stroke} />
        </>
      ) : null}

      {/* Las zzz solo tienen sentido dormido, y van sobre el cuerpo, no sobre la cara. */}
      {mood === "duerme" ? (
        <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M23.4 7.2h3l-3 3.4h3" />
          <path d="M28.2 2.6h2.2v2.5h2.2" />
        </g>
      ) : null}
    </svg>
  );
}

/** Logo: Flexi + el nombre. Header, landing y cualquier lugar donde firme la app. */
export function FlexiLogo({
  className,
  showName = true,
}: {
  className?: string;
  showName?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <Flexi className="h-7 w-auto shrink-0 text-primary" title="FlexWi" />
      {showName ? <span className="text-[17px] font-bold tracking-[-0.03em]">FlexWi</span> : null}
    </span>
  );
}
