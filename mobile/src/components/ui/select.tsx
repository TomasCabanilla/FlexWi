import { Check, ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Sheet, SheetRow } from "./sheet";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** Segunda línea opcional: sirve para explicar la opción sin abrir un tooltip. */
  hint?: string;
}

/**
 * Selector de una opción.
 *
 * En web era un `<Select>` con menú flotante. En móvil el menú flotante es un problema
 * (se corta contra los bordes, no se sabe si sube o baja), así que el disparador abre una
 * hoja inferior con las opciones como filas grandes: cada una es un blanco de 44px+.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  placeholder = "Elegí una opción",
  title,
  disabled,
  className,
}: {
  value?: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        className={cn(
          "h-12 flex-row items-center justify-between gap-2 rounded-xl border border-input bg-card px-3.5",
          disabled && "opacity-50",
          className,
        )}
        style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
      >
        <Text variant="body" numberOfLines={1} muted={!selected} className="flex-1">
          {selected?.label ?? placeholder}
        </Text>
        <ChevronDown size={17} color={colors.mutedForeground} />
      </Pressable>

      <Sheet open={open} onClose={() => setOpen(false)} title={title ?? placeholder}>
        <View className="gap-2 pt-1">
          {options.map((o) => (
            <SheetRow
              key={o.value}
              selected={o.value === value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <View className="min-w-0 flex-1">
                <Text variant="body" className="font-medium">
                  {o.label}
                </Text>
                {o.hint ? (
                  <Text variant="label" muted>
                    {o.hint}
                  </Text>
                ) : null}
              </View>
              {o.value === value ? <Check size={18} color={colors.primary} /> : null}
            </SheetRow>
          ))}
        </View>
      </Sheet>
    </>
  );
}
