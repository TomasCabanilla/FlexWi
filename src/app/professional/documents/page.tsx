"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi, uploadProfessionalDocument } from "@/lib/api/professionals";
import { docStatusMeta, docTypeLabels } from "@/lib/status-meta";
import { formatDate } from "@/lib/format";
import type { DocType } from "@/lib/api/types";

const docTypes: DocType[] = ["DNI", "MATRICULA", "CUIT", "CONSTANCIA_AFIP", "OTHER"];

export default function ProfessionalDocumentsPage() {
  const queryClient = useQueryClient();
  const [docType, setDocType] = useState<DocType>("MATRICULA");
  const fileRef = useRef<HTMLInputElement>(null);

  const query = useQuery({ queryKey: ["professional", "documents"], queryFn: () => professionalsApi.myDocuments() });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadProfessionalDocument(docType, file),
    onSuccess: () => {
      toast.success("Documento enviado para revisión");
      queryClient.invalidateQueries({ queryKey: ["professional", "documents"] });
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos subir el archivo.")),
  });

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) uploadMutation.mutate(file);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documentos"
        description="Subí tu matrícula o documentación para que un admin verifique tu perfil."
      />

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Subir documento</h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full max-w-xs space-y-1.5">
            <label className="text-sm font-medium">Tipo de documento</label>
            <Select value={docType} onValueChange={(v) => setDocType(v as DocType)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {docTypes.map((t) => (
                  <SelectItem key={t} value={t}>
                    {docTypeLabels[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button disabled={uploadMutation.isPending} onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> {uploadMutation.isPending ? "Subiendo…" : "Elegir archivo"}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,application/pdf"
            className="hidden"
            onChange={handleFileChange}
          />
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">Mis documentos</h2>
        {query.isLoading ? (
          <ListSkeleton count={2} />
        ) : !query.data || query.data.length === 0 ? (
          <EmptyState icon={FileCheck2} title="Todavía no subiste documentos" />
        ) : (
          <div className="space-y-1.5">
            {query.data.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{docTypeLabels[d.documentType]}</p>
                  {d.reviewedAt ? (
                    <p className="text-xs text-muted-foreground">Revisado el {formatDate(d.reviewedAt)}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <a href={d.downloadUrl} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                    Ver archivo
                  </a>
                  <StatusBadge map={docStatusMeta} status={d.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
