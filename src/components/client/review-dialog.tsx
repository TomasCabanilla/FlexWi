"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/shared/loading";
import { StarRatingInput } from "@/components/shared/star-rating-input";
import { apiErrorMessage } from "@/lib/api/client";
import { reviewsApi } from "@/lib/api/reviews";

export function ReviewDialog({ appointmentId }: { appointmentId: string }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => reviewsApi.create(appointmentId, { rating, comment: comment || undefined, isPublic }),
    onSuccess: () => {
      toast.success("¡Gracias por tu reseña!");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["reviews", "mine"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", appointmentId] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar tu reseña.")),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({})}>Dejar reseña</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>¿Cómo te fue?</DialogTitle>
          <DialogDescription>Tu reseña ayuda a otros clientes a elegir bien.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Calificación</Label>
            <StarRatingInput value={rating} onChange={setRating} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="comment">Comentario (opcional)</Label>
            <Textarea
              id="comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={1000}
              rows={4}
              placeholder="Contá tu experiencia…"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isPublic} onCheckedChange={() => setIsPublic((v) => !v)} />
            Mostrar mi reseña en el perfil público
          </label>
        </div>
        <DialogFooter>
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Spinner /> : null}
            Enviar reseña
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
