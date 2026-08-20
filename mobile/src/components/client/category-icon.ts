import { Hand, Scissors, Sparkles, Wind, type LucideIcon } from "lucide-react-native";

/**
 * Ícono por rubro.
 *
 * Los rubros vienen del backend como texto, pero una fila de pastillas de texto se lee como
 * un formulario; con ícono se lee como una tienda —es lo que hacen Airbnb o Uber Eats para
 * que la categoría se reconozca sin leer. El mapeo va por slug y cae en un genérico cuando
 * el catálogo suma un rubro nuevo, así nunca queda un hueco.
 */
const BY_SLUG: Record<string, LucideIcon> = {
  barberia: Scissors,
  peluqueria: Wind,
  manicura: Hand,
  estetica: Sparkles,
};

export function categoryIcon(slug: string): LucideIcon {
  return BY_SLUG[slug] ?? Sparkles;
}
