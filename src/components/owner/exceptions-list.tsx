"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { spacesApi } from "@/lib/api/venues";
import { formatDate } from "@/lib/format";

export function ExceptionsList({ spaceId }: { spaceId: string }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState("");
  const [isAvailable, setIsAvailable] = useState(false);
  const [reason, setReason] = useState("");

  const query = useQuery({ queryKey: ["space", spaceId, "availability"], queryFn: () => spacesApi.getAvailability(spaceId) });

  const mutation = useMutation({
    mutationFn: () => spacesApi.addException(spaceId, { exceptionDate: date, isAvailable, reason: reason || undefined }),
    onSuccess: () => {
      toast.success("Excepción agregada");
      setDate("");
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["space", spaceId, "availability"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos agregar la excepción.")),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <label className="text-sm font-medium">Fecha</label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex-1 space-y-1.5">
          <label className="text-sm font-medium">Motivo (opcional)</label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Feriado, mantenimiento…" />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Checkbox checked={isAvailable} onCheckedChange={() => setIsAvailable((v) => !v)} />
          Disponible
        </label>
        <Button disabled={!date || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? <Spinner /> : null}
          Agregar
        </Button>
      </div>

      {!query.data || query.data.exceptions.length === 0 ? (
        <EmptyState title="Sin excepciones cargadas" className="border-none py-6" />
      ) : (
        <div className="space-y-1.5">
          {query.data.exceptions.map((e) => (
            <div key={e.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
              <span>
                {formatDate(e.exceptionDate)} {e.reason ? `· ${e.reason}` : ""}
              </span>
              <span className={e.isAvailable ? "text-success" : "text-destructive"}>
                {e.isAvailable ? "Disponible" : "No disponible"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
