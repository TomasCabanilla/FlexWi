import { CalendarDays } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Calendar } from "./calendar";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { colors } from "@/lib/theme";
import { MONTHS_SHORT, WEEKDAYS_SHORT } from "@/lib/datetime";

function pretty(d: Date): string {
  return `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** Campo de fecha: abre el calendario en una hoja y muestra la fecha elegida en claro. */
export function DateField({
  value,
  onChange,
  placeholder = "Elegí la fecha",
  title,
  minDate,
  maxDate,
  disabled,
  className,
}: {
  value: Date | null;
  onChange: (d: Date) => void;
  placeholder?: string;
  title?: string;
  minDate?: Date;
  maxDate?: Date;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        className={cn(
          "h-12 flex-row items-center gap-2.5 rounded-xl border border-input bg-card px-3.5",
          disabled && "opacity-50",
          className,
        )}
        style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
      >
        <CalendarDays size={17} color={colors.mutedForeground} />
        <Text variant="body" muted={!value} numberOfLines={1} className="flex-1">
          {value ? pretty(value) : placeholder}
        </Text>
      </Pressable>

      <Sheet open={open} onClose={() => setOpen(false)} title={title ?? placeholder}>
        <View className="pt-1">
          <Calendar
            value={value}
            minDate={minDate}
            maxDate={maxDate}
            onChange={(d) => {
              onChange(d);
              setOpen(false);
            }}
          />
        </View>
      </Sheet>
    </>
  );
}
