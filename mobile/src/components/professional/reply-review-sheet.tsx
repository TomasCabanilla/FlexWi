import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { reviewsApi } from "@/lib/api/reviews";

export function ReplyReviewSheet({
  open,
  onClose,
  reviewId,
  mySlug,
}: {
  open: boolean;
  onClose: () => void;
  reviewId: string;
  mySlug: string;
}) {
  const [reply, setReply] = useState("");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => reviewsApi.reply(reviewId, reply.trim()),
    onSuccess: () => {
      toast.success("Respuesta publicada");
      void queryClient.invalidateQueries({ queryKey: ["public-reviews", mySlug] });
      setReply("");
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Responder reseña"
      description="Tu respuesta se muestra públicamente debajo de la reseña."
      footer={
        <Button
          size="lg"
          loading={mutation.isPending}
          disabled={!reply.trim()}
          onPress={() => mutation.mutate()}
        >
          Publicar respuesta
        </Button>
      }
    >
      <Textarea
        value={reply}
        onChangeText={setReply}
        maxLength={1000}
        placeholder="Gracias por tu comentario…"
      />
    </Sheet>
  );
}
