import { Text as RNText, type TextProps as RNTextProps } from "react-native";
import { cn } from "@/lib/utils";

/**
 * Texto con la escala tipográfica del sistema.
 *
 * En web la jerarquía se apoyaba en etiquetas semánticas (h1/h2/p); en React Native todo es
 * `<Text>`, así que el nivel se declara con `variant`. Los mismos seis pasos que definimos
 * para la web: display → title → heading → body → label → caption.
 */
export type TextVariant = "display" | "title" | "heading" | "body" | "label" | "caption";

const VARIANTS: Record<TextVariant, string> = {
  display: "t-display text-foreground",
  title: "t-title text-foreground",
  heading: "t-heading text-foreground",
  body: "t-body text-foreground",
  label: "t-label text-foreground",
  caption: "t-caption text-muted-foreground",
};

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  /** Atajo para el color secundario, que es el caso más repetido. */
  muted?: boolean;
  className?: string;
}

export function Text({ variant = "body", muted, className, ...props }: TextProps) {
  return (
    <RNText
      className={cn(VARIANTS[variant], muted && "text-muted-foreground", className)}
      {...props}
    />
  );
}
