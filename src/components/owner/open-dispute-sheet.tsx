import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";

/**
 * Apertura de disputa sobre un bloque.
 *
 * El default del sistema es siempre el bloque reservado: si el dueño cree que el
 * profesional se quedó de más, no puede inflar el cobro por su cuenta — abre disputa y la
 * resuelve la plataforma.
 */
export function OpenDisputeSheet({
  open,
  onClose,
  bookingId,
  venueId,
}: {
  open: boolean;
  onClose: () => void;
  bookingId: string;
  venueId: string;
}) {
  const [reason, setReason] = useState("");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => rentalsApi.openDispute(bookingId, reason.trim()),
    onSuccess: () => {
      toast.success("Disputa abierta", "Un administrador la va a revisar.");
      setReason("");
      void queryClient.invalidateQueries({ queryKey: ["venue", venueId, "bookings"] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos abrir la disputa.")),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Abrir disputa"
      description="Contale a la plataforma qué pasó con este bloque. Un administrador va a resolverlo."
      footer={
        <Button
          size="lg"
          variant="destructive"
          loading={mutation.isPending}
          disabled={!reason.trim()}
          onPress={() => mutation.mutate()}
        >
          Abrir disputa
        </Button>
      }
    >
      <Textarea
        value={reason}
        onChangeText={setReason}
        maxLength={500}
        placeholder="Ej: el profesional se quedó más tiempo del reservado…"
      />
    </Sheet>
  );
}
