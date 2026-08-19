"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CategoryFormDialog } from "@/components/admin/category-form-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { apiErrorMessage } from "@/lib/api/client";
import { catalogApi } from "@/lib/api/catalog";

export default function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["categories"], queryFn: () => catalogApi.list() });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => catalogApi.deactivate(id),
    onSuccess: () => {
      toast.success("Categoría dada de baja");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Categorías" description="El catálogo de rubros que usan profesionales y espacios." actions={<CategoryFormDialog />} />
      {query.isLoading ? (
        <ListSkeleton count={4} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState icon={Tags} title="Sin categorías" />
      ) : (
        <div className="space-y-1.5">
          {query.data.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-2.5">
              <div className="flex items-center gap-2">
                {c.colorHex ? <span className="size-3 rounded-full" style={{ backgroundColor: c.colorHex }} /> : null}
                <p className="text-sm font-medium">{c.name}</p>
                {!c.isActive ? <Badge variant="secondary">Inactiva</Badge> : null}
              </div>
              <div className="flex items-center gap-1">
                <CategoryFormDialog category={c} />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Dar de baja"
                  disabled={deactivateMutation.isPending}
                  onClick={() => deactivateMutation.mutate(c.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
