"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";

export function OpenDisputeDialog({ bookingId, venueId }: { bookingId: string; venueId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => rentalsApi.openDispute(bookingId, reason),
    onSuccess: () => {
      toast.success("Disputa abierta. Un admin la va a revisar.");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["venue", venueId, "bookings"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos abrir la disputa.")),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ variant: "outline", size: "sm" })}>Abrir disputa</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Abrir disputa</DialogTitle>
          <DialogDescription>Contale a la plataforma qué pasó con este bloque. Un admin va a resolverlo.</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={4}
          maxLength={500}
          placeholder="Ej: el profesional se quedó más tiempo del reservado…"
        />
        <DialogFooter>
          <Button disabled={!reason.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Spinner /> : null}
            Abrir disputa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
