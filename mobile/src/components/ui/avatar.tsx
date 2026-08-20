import { Image } from "expo-image";
import { View } from "react-native";
import { Text } from "./text";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

/**
 * Foto de perfil con respaldo de iniciales.
 *
 * Estaba repetido a mano en varias pantallas con tres tamaños y dos radios distintos. Un
 * solo componente evita que la próxima pantalla invente una cuarta variante.
 */
export function Avatar({
  url,
  firstName,
  lastName,
  size = 44,
  rounded = "full",
  className,
}: {
  url?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  size?: number;
  rounded?: "full" | "xl";
  className?: string;
}) {
  return (
    <View
      style={{ width: size, height: size }}
      className={cn(
        "overflow-hidden bg-accent",
        rounded === "full" ? "rounded-full" : "rounded-2xl",
        className,
      )}
    >
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <View className="size-full items-center justify-center">
          <Text
            style={{ fontSize: Math.max(11, size * 0.36) }}
            className="font-semibold text-accent-foreground"
          >
            {initials(firstName, lastName)}
          </Text>
        </View>
      )}
    </View>
  );
}
