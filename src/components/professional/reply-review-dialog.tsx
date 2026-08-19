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
import { reviewsApi } from "@/lib/api/reviews";

export function ReplyReviewDialog({ reviewId, mySlug }: { reviewId: string; mySlug: string }) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState("");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => reviewsApi.reply(reviewId, reply),
    onSuccess: () => {
      toast.success("Respuesta publicada");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["public-reviews", mySlug] });
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={buttonVariants({ variant: "ghost", size: "sm" })}>Responder</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Responder reseña</DialogTitle>
          <DialogDescription>Tu respuesta se muestra públicamente debajo de la reseña.</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={4}
          maxLength={1000}
          placeholder="Gracias por tu comentario…"
        />
        <DialogFooter>
          <Button disabled={!reply.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Spinner /> : null}
            Publicar respuesta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
