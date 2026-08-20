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
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";
import type { DisputeStatus } from "@/lib/api/types";

const options: { value: DisputeStatus; label: string }[] = [
  { value: "RESOLVED_OWNER", label: "A favor del dueño (cobra el bloque completo)" },
  { value: "RESOLVED_PROFESSIONAL", label: "A favor del profesional (cobra lo declarado)" },
  { value: "RESOLVED_SPLIT", label: "Split (ajustar horas manualmente)" },
];

export function ResolveDisputeDialog({ bookingId, bookedHours }: { bookingId: string; bookedHours: string }) {
  const [open, setOpen] = useState(false);
  const [resolution, setResolution] = useState<DisputeStatus>("RESOLVED_OWNER");
  const [actualHours, setActualHours] = useState(bookedHours);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () =>
      rentalsApi.resolveDispute(bookingId, resolution, resolution === "RESOLVED_SPLIT" ? actualHours : undefined),
    onSuccess: () => {
      toast.success("Disputa resuelta");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["admin", "disputes"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos resolver la disputa.")),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ size: "sm" })}>Resolver</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Resolver disputa</DialogTitle>
          <DialogDescription>Bloque reservado: {bookedHours} h.</DialogDescription>
        </DialogHeader>
        <RadioGroup value={resolution} onValueChange={(v) => setResolution(v as DisputeStatus)} className="space-y-2">
          {options.map((o) => (
            <label key={o.value} className="flex items-center gap-2 text-sm">
              <RadioGroupItem value={o.value} />
              {o.label}
            </label>
          ))}
        </RadioGroup>
        {resolution === "RESOLVED_SPLIT" ? (
          <div className="space-y-1.5">
            <Label htmlFor="actualHours">Horas a facturar</Label>
            <Input id="actualHours" value={actualHours} onChange={(e) => setActualHours(e.target.value)} />
          </div>
        ) : null}
        <DialogFooter>
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Spinner /> : null}
            Confirmar resolución
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
