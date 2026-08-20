import { Image } from "expo-image";
import { Check, ImageOff, Plus, Sparkles, Trash2, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { spaceTypeLabels } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { MAX_SPACE_PHOTOS } from "@/lib/api/venues";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { Category, SpaceType } from "@/lib/api/types";

/** Estado de un espacio mientras se lo está cargando (todo string, como en los campos). */
export interface SpaceDraft {
  key: string;
  name: string;
  spaceType: SpaceType;
  basePriceHour: string;
  capacity: string;
  autoApprove: boolean;
  categoryIds: string[];
  amenities: string[];
  photos: string[];
}

export function emptySpace(): SpaceDraft {
  return {
    key: Math.random().toString(36).slice(2),
    name: "",
    spaceType: "CHAIR",
    basePriceHour: "",
    capacity: "1",
    autoApprove: true,
    categoryIds: [],
    amenities: [],
    photos: [],
  };
}

/** "1500", "1500,50" y "1.500,50" → "1500.00". Devuelve "" si no es un monto usable. */
export function normalizeMoney(raw: string): string {
  const cleaned = raw.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(cleaned)) return "";
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return "";
  return value.toFixed(2);
}

/** Lo que casi todo local ofrece: se togglean con un toque en vez de tipear. */
export const COMMON_AMENITIES = [
  "Wi-Fi",
  "Aire acondicionado",
  "Baño privado",
  "Estacionamiento",
  "Recepción",
  "Lavabo",
  "Esterilizador",
  "Vestuario",
  "Música",
  "Accesible",
];

/** Fotos de muestra para probar rápido sin tener que buscar URLs a mano. */
const SAMPLE_PHOTOS = [
  "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?w=800",
  "https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?w=800",
  "https://images.unsplash.com/photo-1600948836101-f9ffda59d250?w=800",
  "https://images.unsplash.com/photo-1562322140-8baeececf3df?w=800",
  "https://images.unsplash.com/photo-1580618672591-eb180b1a973f?w=800",
  "https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?w=800",
];

/** Pastilla de selección múltiple. Alto 36 para que entre cómoda bajo el pulgar. */
export function TagChip({
  active,
  onPress,
  children,
}: {
  active?: boolean;
  onPress: () => void;
  children: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      className={cn(
        "h-9 flex-row items-center gap-1.5 rounded-full border px-3.5",
        active ? "border-primary bg-primary" : "border-border bg-card",
      )}
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
    >
      {active ? <Check size={13} color={colors.primaryForeground} strokeWidth={3} /> : null}
      <Text variant="label" className={cn("font-medium", active && "text-primary-foreground")}>
        {children}
      </Text>
    </Pressable>
  );
}

export function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * Ficha de carga de un espacio: nombre, tipo, precio, rubros, características y fotos.
 *
 * Todo en una sola tarjeta a propósito. El alta anterior obligaba a crear el espacio, salir,
 * volver a entrar para las fotos, salir de nuevo para los horarios… Acá se completa de
 * corrido y recién al final se manda todo junto.
 */
export function SpaceEditor({
  space,
  categories,
  index,
  canRemove,
  onChange,
  onRemove,
}: {
  space: SpaceDraft;
  categories: Category[];
  index: number;
  canRemove: boolean;
  onChange: (patch: Partial<SpaceDraft>) => void;
  onRemove: () => void;
}) {
  const [photoUrl, setPhotoUrl] = useState("");
  const [customAmenity, setCustomAmenity] = useState("");
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [showSamples, setShowSamples] = useState(false);

  function addPhoto(url: string) {
    const clean = url.trim();
    if (!clean || space.photos.length >= MAX_SPACE_PHOTOS) return;
    if (!/^https?:\/\//i.test(clean)) return;
    if (space.photos.includes(clean)) return;
    onChange({ photos: [...space.photos, clean] });
    setPhotoUrl("");
  }

  function addCustomAmenity() {
    const clean = customAmenity.trim();
    if (!clean) return;
    if (!space.amenities.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      onChange({ amenities: [...space.amenities, clean] });
    }
    setCustomAmenity("");
  }

  const urlIsValid = photoUrl.trim() === "" || /^https?:\/\//i.test(photoUrl.trim());
  const extraAmenities = space.amenities.filter((a) => !COMMON_AMENITIES.includes(a));

  return (
    <Card className="gap-4 p-4">
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="heading" numberOfLines={1} className="flex-1">
          {space.name.trim() || `Espacio ${index + 1}`}
        </Text>
        {canRemove ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRemove}
            hitSlop={8}
            accessibilityLabel={`Quitar espacio ${index + 1}`}
            className="size-10 items-center justify-center rounded-full"
          >
            <Trash2 size={16} color={colors.destructive} />
          </Pressable>
        ) : null}
      </View>

      <Field label="¿Qué alquilás?">
        <Input
          value={space.name}
          onChangeText={(v) => onChange({ name: v })}
          placeholder="Ej: Sillón 1, Camilla del fondo"
        />
      </Field>

      <View className="gap-2">
        <Text variant="label" className="font-medium">
          Tipo
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
          className="grow-0"
        >
          {Object.entries(spaceTypeLabels).map(([value, label]) => (
            <TagChip
              key={value}
              active={space.spaceType === value}
              onPress={() => onChange({ spaceType: value as SpaceType })}
            >
              {label}
            </TagChip>
          ))}
        </ScrollView>
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Field label="Precio por hora">
            <Input
              value={space.basePriceHour}
              onChangeText={(v) => onChange({ basePriceHour: v })}
              keyboardType="decimal-pad"
              placeholder="1500"
            />
          </Field>
        </View>
        <View className="flex-1">
          <Field label="Capacidad">
            <Input
              value={space.capacity}
              onChangeText={(v) => onChange({ capacity: v })}
              keyboardType="number-pad"
            />
          </Field>
        </View>
      </View>

      {/* Rubros: multi-selección. */}
      <View className="gap-2">
        <View>
          <Text variant="label" className="font-medium">
            ¿Para qué rubros sirve?
          </Text>
          <Text variant="label" muted>
            Elegí todos los que apliquen. Si no marcás ninguno, lo ve cualquier profesional.
          </Text>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {categories.map((c) => (
            <TagChip
              key={c.id}
              active={space.categoryIds.includes(c.id)}
              onPress={() => onChange({ categoryIds: toggleValue(space.categoryIds, c.id) })}
            >
              {c.name}
            </TagChip>
          ))}
        </View>
      </View>

      {/* Características: presets + texto libre, también múltiples. */}
      <View className="gap-2">
        <View>
          <Text variant="label" className="font-medium">
            Características
          </Text>
          <Text variant="label" muted>
            Lo que el profesional se encuentra al llegar.
          </Text>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {COMMON_AMENITIES.map((a) => (
            <TagChip
              key={a}
              active={space.amenities.includes(a)}
              onPress={() => onChange({ amenities: toggleValue(space.amenities, a) })}
            >
              {a}
            </TagChip>
          ))}
        </View>

        {extraAmenities.length > 0 ? (
          <View className="flex-row flex-wrap gap-2">
            {extraAmenities.map((a) => (
              <View
                key={a}
                className="h-9 flex-row items-center gap-1 rounded-full border border-primary bg-primary px-3"
              >
                <Text variant="label" className="font-medium text-primary-foreground">
                  {a}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onChange({ amenities: space.amenities.filter((x) => x !== a) })}
                  hitSlop={8}
                  accessibilityLabel={`Quitar ${a}`}
                >
                  <X size={13} color={colors.primaryForeground} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <Input
              value={customAmenity}
              onChangeText={setCustomAmenity}
              placeholder="Agregar otra…"
              onSubmitEditing={addCustomAmenity}
              returnKeyType="done"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={addCustomAmenity}
            disabled={!customAmenity.trim()}
            className={cn(
              "h-12 flex-row items-center gap-1.5 rounded-xl border border-border px-3",
              !customAmenity.trim() && "opacity-40",
            )}
          >
            <Plus size={14} color={colors.foreground} />
            <Text variant="label" className="font-medium">
              Sumar
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Fotos */}
      <View className="gap-2">
        <View>
          <Text variant="label" className="font-medium">
            Fotos ({space.photos.length}/{MAX_SPACE_PHOTOS})
          </Text>
          <Text variant="label" muted>
            La primera es la portada — es la que ve el profesional en la búsqueda.
          </Text>
        </View>

        {space.photos.length > 0 ? (
          <View className="flex-row flex-wrap gap-2">
            {space.photos.map((url, i) => (
              <View
                key={url}
                className="relative aspect-[4/3] w-[31%] overflow-hidden rounded-xl border border-border"
              >
                {broken[url] ? (
                  <View className="size-full items-center justify-center gap-1 bg-muted">
                    <ImageOff size={16} color={colors.mutedForeground} />
                  </View>
                ) : (
                  <Image
                    source={{ uri: url }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                    onError={() => setBroken((b) => ({ ...b, [url]: true }))}
                  />
                )}
                {i === 0 ? (
                  <View className="absolute left-1 top-1 rounded-full bg-foreground/85 px-1.5 py-0.5">
                    <Text className="text-[9px] font-bold text-background">Portada</Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onChange({ photos: space.photos.filter((p) => p !== url) })}
                  hitSlop={6}
                  accessibilityLabel={`Quitar foto ${i + 1}`}
                  className="absolute right-1 top-1 size-7 items-center justify-center rounded-full bg-background/90"
                >
                  <Trash2 size={13} color={colors.destructive} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {space.photos.length < MAX_SPACE_PHOTOS ? (
          <>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Input
                  value={photoUrl}
                  onChangeText={setPhotoUrl}
                  placeholder="Pegá el link de una foto"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  error={urlIsValid ? undefined : "Tiene que empezar con http:// o https://"}
                  onSubmitEditing={() => addPhoto(photoUrl)}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => addPhoto(photoUrl)}
                disabled={!photoUrl.trim() || !urlIsValid}
                className={cn(
                  "h-12 flex-row items-center gap-1.5 rounded-xl border border-border px-3",
                  (!photoUrl.trim() || !urlIsValid) && "opacity-40",
                )}
              >
                <Plus size={14} color={colors.foreground} />
                <Text variant="label" className="font-medium">
                  Sumar
                </Text>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setShowSamples((v) => !v)}
              className="min-h-9 flex-row items-center gap-1.5"
            >
              <Sparkles size={14} color={colors.primary} />
              <Text variant="label" className="font-semibold text-primary">
                {showSamples ? "Ocultar fotos de ejemplo" : "Usar una foto de ejemplo"}
              </Text>
            </Pressable>

            {showSamples ? (
              <View className="flex-row flex-wrap gap-2">
                {SAMPLE_PHOTOS.filter((p) => !space.photos.includes(p)).map((url) => (
                  <Pressable
                    accessibilityRole="button"
                    key={url}
                    onPress={() => addPhoto(url)}
                    className="aspect-[4/3] w-[31%] overflow-hidden rounded-lg border border-border"
                    style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
                  >
                    <Image
                      source={{ uri: url }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      <View className="rounded-xl border border-border p-3">
        <Switch
          value={space.autoApprove}
          onChange={(v) => onChange({ autoApprove: v })}
          label="Reserva instantánea"
          hint="El profesional reserva sin esperar tu confirmación. Recomendado: se alquila mucho más."
        />
      </View>
    </Card>
  );
}
