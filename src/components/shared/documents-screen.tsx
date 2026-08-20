import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import {
  Award,
  Building2,
  CircleCheck,
  Clock3,
  ExternalLink,
  FileCheck2,
  FileText,
  Lock,
  Receipt,
  ShieldCheck,
  TriangleAlert,
  Upload,
} from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import { EmptyState } from "@/components/shared/empty-state";
import { Screen, ScreenHeader, ScreenScroll, Section } from "@/components/shared/screen";
import { StatusBadge, docMeta, docTypeLabels } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi, uploadProfessionalDocument } from "@/lib/api/professionals";
import { ownersApi, uploadOwnerDocument } from "@/lib/api/venues";
import type { LocalFile } from "@/lib/api/upload";
import { formatDate } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { DocType, OwnerDocument, ProfessionalDocument } from "@/lib/api/types";

type IconType = React.ComponentType<{ size?: number; color?: string }>;

const DOC_TYPES: DocType[] = ["DNI", "MATRICULA", "CUIT", "CONSTANCIA_AFIP", "OTHER"];

/** Cada tipo con su ícono: en una lista de cinco archivos, el ícono ubica antes que el texto. */
const DOC_ICONS: Record<string, IconType> = {
  DNI: FileText,
  MATRICULA: Award,
  CUIT: Building2,
  CONSTANCIA_AFIP: Receipt,
  OTHER: FileText,
};

/**
 * Documentación de verificación (KYC). La comparten profesional y dueño porque el flujo es
 * idéntico y sólo cambia el endpoint.
 *
 * El archivo se elige con el selector nativo y se sube directo al storage privado con la
 * URL firmada que devuelve el backend: el archivo nunca pasa por nuestro servidor.
 */
export function DocumentsScreen({ role }: { role: "PROFESSIONAL" | "OWNER" }) {
  const queryClient = useQueryClient();
  const isPro = role === "PROFESSIONAL";
  const [docType, setDocType] = useState<DocType>(isPro ? "MATRICULA" : "CUIT");

  const queryKey = [isPro ? "professional" : "owner", "documents"];
  const query = useQuery({
    queryKey,
    queryFn: (): Promise<(ProfessionalDocument | OwnerDocument)[]> =>
      isPro ? professionalsApi.myDocuments() : ownersApi.myDocuments(),
  });

  const upload = useMutation({
    mutationFn: (file: LocalFile) =>
      isPro ? uploadProfessionalDocument(docType, file) : uploadOwnerDocument(docType, file),
    onSuccess: () => {
      toast.success("Documento enviado", "Un administrador lo va a revisar.");
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos subir el archivo.")),
  });

  async function pickAndUpload() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["image/png", "image/jpeg", "application/pdf"],
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;
    upload.mutate({
      uri: asset.uri,
      name: asset.name ?? "documento",
      // El backend firma la política con este MIME: si no viene, asumimos PDF.
      type: asset.mimeType ?? "application/pdf",
    });
  }

  const docs = query.data ?? [];
  const approved = docs.filter((d) => d.status === "APPROVED").length;
  const pending = docs.filter((d) => d.status === "PENDING").length;
  const rejected = docs.filter((d) => d.status === "REJECTED");
  // Los rechazados primero: son los únicos que piden una acción del usuario.
  const ordered = docs.slice().sort((a, b) => statusWeight(a.status) - statusWeight(b.status));

  return (
    <Screen>
      <ScreenHeader
        title="Documentos"
        description={
          isPro
            ? "Subí tu matrícula o documentación para que verifiquemos tu perfil."
            : "Subí la documentación de tu negocio para verificar tus locales."
        }
        back
      />

      <ScreenScroll
        refreshing={query.isFetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
        contentClassName="gap-6"
      >
        {/* Estado de la verificación de un vistazo. Sin esto, la pantalla obliga a leer
            fila por fila para saber si falta algo. */}
        {!query.isLoading && docs.length > 0 ? (
          <Card className="gap-3 p-4">
            <View className="flex-row items-center gap-3">
              <View
                className={
                  rejected.length > 0
                    ? "size-11 items-center justify-center rounded-2xl bg-destructive/10"
                    : pending > 0
                      ? "size-11 items-center justify-center rounded-2xl bg-warning/20"
                      : "size-11 items-center justify-center rounded-2xl bg-success/15"
                }
              >
                {rejected.length > 0 ? (
                  <TriangleAlert size={21} color={colors.destructive} />
                ) : pending > 0 ? (
                  <Clock3 size={21} color={colors.warningForeground} />
                ) : (
                  <ShieldCheck size={21} color={colors.successForeground} />
                )}
              </View>

              <View className="min-w-0 flex-1">
                <Text variant="heading" numberOfLines={1}>
                  {rejected.length > 0
                    ? "Hay documentos rechazados"
                    : pending > 0
                      ? "Estamos revisando tus documentos"
                      : "Documentación al día"}
                </Text>
                <Text variant="label" muted numberOfLines={2}>
                  {rejected.length > 0
                    ? "Subí de nuevo los que figuran rechazados para completar tu verificación."
                    : pending > 0
                      ? "La revisión suele demorar poco. Te avisamos cuando esté lista."
                      : "Tus documentos están aprobados. No tenés nada pendiente."}
                </Text>
              </View>
            </View>

            <View className="flex-row gap-2">
              <Tally icon={CircleCheck} value={approved} label="aprobados" />
              <Tally icon={Clock3} value={pending} label="en revisión" />
              <Tally icon={TriangleAlert} value={rejected.length} label="rechazados" />
            </View>
          </Card>
        ) : null}

        <Section title="Subir un documento">
          <Card className="gap-3 p-4">
            <View className="flex-row items-center gap-2">
              <Upload size={16} color={colors.primary} />
              <Text variant="heading" className="flex-1">
                Elegí el tipo y el archivo
              </Text>
            </View>

            <Select
              value={docType}
              onChange={setDocType}
              options={DOC_TYPES.map((t) => ({ value: t, label: docTypeLabels[t] }))}
              title="Tipo de documento"
            />

            <Button loading={upload.isPending} onPress={() => void pickAndUpload()}>
              <Upload size={16} color={colors.primaryForeground} />
              <Text variant="label" className="font-semibold text-primary-foreground">
                {upload.isPending ? "Subiendo…" : "Elegir archivo"}
              </Text>
            </Button>

            <View className="flex-row items-center gap-1.5">
              <FileCheck2 size={13} color={colors.mutedForeground} />
              <Text variant="label" muted className="flex-1">
                Aceptamos imágenes (JPG, PNG) y PDF.
              </Text>
            </View>
          </Card>
        </Section>

        <Section title="Mis documentos">
          {query.isLoading ? (
            <CardListSkeleton rows={2} />
          ) : docs.length === 0 ? (
            <EmptyState
              icon={FileCheck2}
              title="Todavía no subiste documentos"
              description={
                isPro
                  ? "Con tu matrícula verificada tu perfil aparece con la insignia de verificado."
                  : "Con la documentación verificada tus locales pueden publicarse sin demoras."
              }
            />
          ) : (
            <View className="gap-2.5">
              {ordered.map((d) => {
                const Icon = DOC_ICONS[d.documentType] ?? FileText;
                const isRejected = d.status === "REJECTED";
                return (
                  <Card key={d.id} className="gap-3 p-4">
                    <View className="flex-row items-center gap-3">
                      <View
                        className={
                          isRejected
                            ? "size-11 items-center justify-center rounded-2xl bg-destructive/10"
                            : "size-11 items-center justify-center rounded-2xl bg-accent"
                        }
                      >
                        <Icon
                          size={20}
                          color={isRejected ? colors.destructive : colors.accentForeground}
                        />
                      </View>

                      <View className="min-w-0 flex-1">
                        <Text variant="heading" numberOfLines={1}>
                          {docTypeLabels[d.documentType] ?? d.documentType}
                        </Text>
                        <Text variant="label" muted numberOfLines={1}>
                          {d.reviewedAt
                            ? `Revisado el ${formatDate(d.reviewedAt)}`
                            : "Esperando revisión"}
                        </Text>
                      </View>

                      <StatusBadge map={docMeta} value={d.status} />
                    </View>

                    {isRejected ? (
                      <Text variant="label" className="text-destructive">
                        Subilo de nuevo: elegí el mismo tipo arriba y cargá un archivo legible.
                      </Text>
                    ) : null}

                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      onPress={() => void Linking.openURL(d.downloadUrl)}
                    >
                      <ExternalLink size={14} color={colors.foreground} />
                      <Text variant="label" className="font-semibold">
                        Ver archivo
                      </Text>
                    </Button>
                  </Card>
                );
              })}
            </View>
          )}
        </Section>

        <View className="flex-row items-start gap-2 rounded-xl bg-muted px-3.5 py-3">
          <Lock size={16} color={colors.mutedForeground} style={{ marginTop: 2 }} />
          <Text variant="label" muted className="flex-1">
            Tus documentos se guardan cifrados y sólo los ve el equipo de verificación.
          </Text>
        </View>
      </ScreenScroll>
    </Screen>
  );
}

/** Rechazado primero, después en revisión, al final lo aprobado: el orden de lo que hay que atender. */
function statusWeight(status: string): number {
  if (status === "REJECTED") return 0;
  if (status === "PENDING") return 1;
  return 2;
}

/** Contador chico del panel de estado. En cero queda apagado para que no compita con los demás. */
function Tally({ icon: Icon, value, label }: { icon: IconType; value: number; label: string }) {
  const off = value === 0;
  return (
    <View
      className={
        off
          ? "flex-1 items-center gap-0.5 rounded-xl bg-muted/60 px-2 py-2.5"
          : "flex-1 items-center gap-0.5 rounded-xl bg-muted px-2 py-2.5"
      }
    >
      <View className="flex-row items-center gap-1">
        <Icon size={13} color={colors.mutedForeground} />
        <Text
          className={
            off
              ? "text-[17px] font-bold leading-none tabular-nums text-muted-foreground"
              : "text-[17px] font-bold leading-none tabular-nums text-foreground"
          }
        >
          {value}
        </Text>
      </View>
      <Text variant="label" muted numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
