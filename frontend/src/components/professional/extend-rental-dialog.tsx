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
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage } from "@/lib/api/client";
import { rentalsApi } from "@/lib/api/rentals";
import { formatMoney, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Extender es "un rato más", no "elegir una fecha": ofrecemos incrementos, no un date-picker. */
const INCREMENTS_MIN = [30, 60, 90, 120, 180];

export function ExtendRentalDialog({
  bookingId,
  currentEnd,
  pricePerHour,
}: {
  bookingId: string;
  currentEnd: string;
  pricePerHour?: string;
}) {
  const [open, setOpen] = useState(false);
  const [extraMin, setExtraMin] = useState(60);
  const queryClient = useQueryClient();

  const newEnd = new Date(new Date(currentEnd).getTime() + extraMin * 60_000);
  const extraCost = pricePerHour ? Number(pricePerHour) * (extraMin / 60) : null;

  const mutation = useMutation({
    mutationFn: () => rentalsApi.extend(bookingId, newEnd.toISOString()),
    onSuccess: () => {
      toast.success("Bloque extendido");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["rentals", "mine"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos extender el bloque.")),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ variant: "outline", size: "sm", className: "rounded-xl" })}>
        Extender
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Extender el bloque</DialogTitle>
          <DialogDescription>
            Termina a las {formatTime(currentEnd)} · elegí cuánto más lo necesitás
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2">
          {INCREMENTS_MIN.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setExtraMin(m)}
              className={cn(
                "rounded-xl border py-2.5 text-[13px] font-medium transition-colors",
                extraMin === m
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card hover:bg-muted",
              )}
            >
              +{m < 60 ? `${m} min` : `${m / 60} h`}
            </button>
          ))}
        </div>

        <div className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px]">
          <p>
            Nuevo fin: <span className="font-semibold">{formatTime(newEnd)}</span>
          </p>
          {extraCost !== null ? (
            <p className="mt-0.5 text-muted-foreground">
              Costo extra aproximado: <span className="font-medium text-foreground">{formatMoney(extraCost)}</span>
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button className="rounded-xl" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Spinner /> : null}
            Confirmar extensión
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
