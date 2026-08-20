import { Image } from "expo-image";
import { ImageOff } from "lucide-react-native";
import { useState } from "react";
import {
  FlatList,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { cn } from "@/lib/utils";
import { colors, dotShadow } from "@/lib/theme";

/**
 * Carrusel de fotos con paginado nativo.
 *
 * En web esto era scroll-snap de CSS. En RN el equivalente es `pagingEnabled`: cada foto
 * ocupa exactamente el ancho medido del contenedor, así que el gesto siempre cae parado en
 * una foto y nunca a mitad de camino.
 *
 * El ancho se MIDE con `onLayout`; antes llegaba por prop calculada desde
 * `Dimensions.get("window")`. Ese atajo funcionaba en un teléfono, pero en el navegador
 * devolvía el ancho de la ventana (1280px) en vez del de la columna de la app (460px): la
 * foto se renderizaba a 1248×702 y tapaba la pantalla entera. Medir el contenedor real vale
 * para las tres plataformas y para cualquier lugar donde se anide el carrusel.
 */
export function PhotoCarousel({
  photos,
  aspectRatio = 16 / 10,
  className,
}: {
  photos: { id: string; url: string }[];
  aspectRatio?: number;
  className?: string;
}) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  function onLayout(e: LayoutChangeEvent) {
    const next = Math.round(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  }

  function onScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width > 0) setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  }

  const height = width > 0 ? width / aspectRatio : 0;

  if (photos.length === 0) {
    return (
      <View
        onLayout={onLayout}
        style={{ aspectRatio }}
        className={cn("w-full items-center justify-center bg-muted", className)}
      >
        <ImageOff size={24} color={colors.mutedForeground} />
      </View>
    );
  }

  return (
    <View onLayout={onLayout} style={{ aspectRatio }} className={cn("relative w-full", className)}>
      {/* Hasta que no se midió el contenedor no se pinta nada: dibujar con un ancho
          provisional produce un salto visible cuando llega la medida real. */}
      {width > 0 ? (
        <>
          <FlatList
            data={photos}
            keyExtractor={(p) => p.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScrollEnd}
            renderItem={({ item }) => (
              <Image
                source={{ uri: item.url }}
                style={{ width, height }}
                contentFit="cover"
                transition={180}
              />
            )}
          />

          {photos.length > 1 ? (
            <View
              style={{ pointerEvents: "none" }}
              className="absolute inset-x-0 bottom-2 flex-row justify-center gap-1.5"
            >
              {photos.map((p, i) => (
                <View
                  key={p.id}
                  className={cn(
                    "size-1.5 rounded-full bg-white",
                    i === index ? "opacity-100" : "opacity-50",
                  )}
                  style={dotShadow}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
