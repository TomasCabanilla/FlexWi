"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { apiErrorMessage } from "@/lib/api/client";
import { professionalsApi } from "@/lib/api/professionals";
import { ownersApi } from "@/lib/api/venues";
import { docStatusMeta, docTypeLabels } from "@/lib/status-meta";

function ProDocsTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["admin", "pro-documents"], queryFn: () => professionalsApi.adminListDocuments("PENDING") });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) =>
      professionalsApi.adminReviewDocument(id, status),
    onSuccess: () => {
      toast.success("Documento revisado");
      queryClient.invalidateQueries({ queryKey: ["admin", "pro-documents"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (query.isLoading) return <ListSkeleton count={3} />;
  if (!query.data || query.data.length === 0) return <EmptyState icon={FileCheck2} title="Sin documentos pendientes" className="border-none py-10" />;

  return (
    <div className="space-y-1.5">
      {query.data.map((d) => (
        <div key={d.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
          <div>
            <p className="text-sm font-medium">{docTypeLabels[d.documentType]}</p>
            <p className="text-xs text-muted-foreground">Profesional #{d.professionalId.slice(0, 8)}</p>
          </div>
          <div className="flex items-center gap-2">
            <a href={d.downloadUrl} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
              Ver archivo
            </a>
            <StatusBadge map={docStatusMeta} status={d.status} />
            <Button size="sm" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: d.id, status: "APPROVED" })}>
              Aprobar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ id: d.id, status: "REJECTED" })}
            >
              Rechazar
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

function OwnerDocsTab() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["admin", "owner-documents"], queryFn: () => ownersApi.adminListDocuments("PENDING") });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) => ownersApi.adminReviewDocument(id, status),
    onSuccess: () => {
      toast.success("Documento revisado");
      queryClient.invalidateQueries({ queryKey: ["admin", "owner-documents"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (query.isLoading) return <ListSkeleton count={3} />;
  if (!query.data || query.data.length === 0) return <EmptyState icon={FileCheck2} title="Sin documentos pendientes" className="border-none py-10" />;

  return (
    <div className="space-y-1.5">
      {query.data.map((d) => (
        <div key={d.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
          <div>
            <p className="text-sm font-medium">{docTypeLabels[d.documentType]}</p>
            <p className="text-xs text-muted-foreground">Dueño #{d.ownerId.slice(0, 8)}</p>
          </div>
          <div className="flex items-center gap-2">
            <a href={d.downloadUrl} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
              Ver archivo
            </a>
            <StatusBadge map={docStatusMeta} status={d.status} />
            <Button size="sm" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: d.id, status: "APPROVED" })}>
              Aprobar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ id: d.id, status: "REJECTED" })}
            >
              Rechazar
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AdminKycPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Verificación KYC" description="Documentos de profesionales y dueños pendientes de revisión." />
      <Tabs defaultValue="pro">
        <TabsList>
          <TabsTrigger value="pro">Profesionales</TabsTrigger>
          <TabsTrigger value="owner">Dueños</TabsTrigger>
        </TabsList>
        <TabsContent value="pro" className="mt-4">
          <ProDocsTab />
        </TabsContent>
        <TabsContent value="owner" className="mt-4">
          <OwnerDocsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
