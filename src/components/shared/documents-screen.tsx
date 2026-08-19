import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { FileCheck2, Upload } from "lucide-react-native";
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

const DOC_TYPES: DocType[] = ["DNI", "MATRICULA", "CUIT", "CONSTANCIA_AFIP", "OTHER"];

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
      >
        <Card className="gap-3 p-4">
          <Text variant="heading">Subir documento</Text>
          <Select
            value={docType}
            onChange={setDocType}
            options={DOC_TYPES.map((t) => ({ value: t, label: docTypeLabels[t] }))}
            title="Tipo de documento"
          />
          <Button loading={upload.isPending} onPress={() => void pickAndUpload()}>
            <Upload size={16} color="#FFFFFF" />
            <Text variant="label" className="font-semibold text-primary-foreground">
              {upload.isPending ? "Subiendo…" : "Elegir archivo"}
            </Text>
          </Button>
          <Text variant="label" muted>
            Aceptamos imágenes (JPG, PNG) y PDF. El archivo va a un almacenamiento privado.
          </Text>
        </Card>

        <Section title="Mis documentos">
          {query.isLoading ? (
            <CardListSkeleton rows={2} />
          ) : (query.data ?? []).length === 0 ? (
            <EmptyState icon={FileCheck2} title="Todavía no subiste documentos" />
          ) : (
            (query.data ?? []).map((d) => (
              <Card key={d.id} className="flex-row items-center gap-3 p-4">
                <View className="min-w-0 flex-1">
                  <Text variant="body" className="font-medium">
                    {docTypeLabels[d.documentType]}
                  </Text>
                  {d.reviewedAt ? (
                    <Text variant="label" muted>
                      Revisado el {formatDate(d.reviewedAt)}
                    </Text>
                  ) : (
                    <Text variant="label" muted>
                      Esperando revisión
                    </Text>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-1 self-start px-0"
                    onPress={() => void Linking.openURL(d.downloadUrl)}
                  >
                    <Text variant="label" className="font-semibold text-primary">
                      Ver archivo
                    </Text>
                  </Button>
                </View>
                <StatusBadge map={docMeta} value={d.status} />
              </Card>
            ))
          )}
        </Section>

        <View className="flex-row items-start gap-2 rounded-xl bg-muted px-3.5 py-3">
          <FileCheck2 size={16} color={colors.mutedForeground} style={{ marginTop: 2 }} />
          <Text variant="label" muted className="flex-1">
            Tus documentos se guardan cifrados y sólo los ve el equipo de verificación.
          </Text>
        </View>
      </ScreenScroll>
    </Screen>
  );
}
