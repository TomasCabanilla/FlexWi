import { ActivityIndicator, Pressable, type PressableProps } from "react-native";
import { colors } from "@/lib/theme";
import { Text } from "./text";
import { cn } from "@/lib/utils";

type Variant = "default" | "outline" | "ghost" | "destructive" | "secondary" | "accent";
type Size = "sm" | "default" | "lg" | "icon";

/**
 * Botón táctil.
 *
 * Alturas pensadas para el pulgar: 44px por defecto y 52 en `lg`. En web el mínimo era 40,
 * pero en un teléfono real conviene el estándar de 44 que recomiendan iOS y Android.
 * El feedback de presión va por `pressed` (no hay :hover en un celular).
 */
const CONTAINER: Record<Variant, string> = {
  default: "bg-primary",
  secondary: "bg-secondary",
  outline: "border border-input bg-transparent",
  ghost: "bg-transparent",
  destructive: "bg-destructive",
  // Acción afirmativa pero no final: "proponer", "elegir". Tiñe sin gritar como el primario.
  accent: "bg-accent",
};

/**
 * Estado deshabilitado.
 *
 * No es `opacity-50` sobre el color de la variante: un primario al 50% queda lavanda
 * desvaído y parece un botón roto o a medio cargar, no uno que todavía no se puede tocar.
 * Un gris plano dice "falta algo" sin sugerir que la app falló.
 */
const DISABLED: Record<Variant, string> = {
  default: "bg-muted",
  secondary: "bg-muted",
  outline: "border border-border bg-transparent",
  ghost: "bg-transparent",
  destructive: "bg-muted",
  accent: "bg-muted",
};

const LABEL: Record<Variant, string> = {
  default: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  outline: "text-foreground",
  ghost: "text-foreground",
  destructive: "text-destructive-foreground",
  accent: "text-accent-foreground",
};

const SIZE: Record<Size, string> = {
  sm: "h-10 px-3.5",
  default: "h-12 px-5",
  lg: "h-14 px-6",
  icon: "h-12 w-12",
};

export interface ButtonProps extends Omit<PressableProps, "children"> {
  children?: React.ReactNode;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  className?: string;
  textClassName?: string;
}

export function Button({
  children,
  variant = "default",
  size = "default",
  loading,
  disabled,
  className,
  textClassName,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;
  // Cargando ≠ deshabilitado: mientras carga conserva su color, porque la acción sí se
  // disparó y el usuario tiene que ver que está pasando algo.
  const showDisabledStyle = !!disabled && !loading;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      accessibilityState={{ disabled: isDisabled, busy: !!loading }}
      className={cn(
        "flex-row items-center justify-center gap-2 rounded-xl",
        showDisabledStyle ? DISABLED[variant] : CONTAINER[variant],
        SIZE[size],
        loading && "opacity-80",
        className,
      )}
      // El feedback de presión va por `style`: NativeWind resuelve `className` a un objeto
      // estático, así que no admite la forma de función que expone Pressable.
      style={({ pressed }) => (pressed && !isDisabled ? { opacity: 0.8 } : null)}
      {...props}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === "default" ? colors.primaryForeground : undefined}
        />
      ) : null}
      {typeof children === "string" ? (
        <Text
          variant="label"
          className={cn(
            "font-semibold",
            showDisabledStyle ? "text-muted-foreground" : LABEL[variant],
            textClassName,
          )}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </Pressable>
  );
}
