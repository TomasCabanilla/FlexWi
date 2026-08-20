import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { StarRatingInput } from "@/components/shared/star-rating";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet } from "@/components/ui/sheet";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api/client";
import { reviewsApi } from "@/lib/api/reviews";

/** Reseña del turno completado: puntaje obligatorio, comentario opcional. */
export function ReviewSheet({
  open,
  onClose,
  appointmentId,
}: {
  open: boolean;
  onClose: () => void;
  appointmentId: string;
}) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () =>
      reviewsApi.create(appointmentId, { rating, comment: comment.trim() || undefined, isPublic }),
    onSuccess: () => {
      toast.success("¡Gracias por tu reseña!");
      void queryClient.invalidateQueries({ queryKey: ["reviews", "mine"] });
      void queryClient.invalidateQueries({ queryKey: ["appointment", appointmentId] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "No pudimos guardar tu reseña.")),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="¿Cómo te fue?"
      description="Tu reseña ayuda a otros clientes a elegir bien."
      footer={
        <Button size="lg" loading={mutation.isPending} onPress={() => mutation.mutate()}>
          Enviar reseña
        </Button>
      }
    >
      <View className="gap-4 pt-1">
        <View className="gap-1.5">
          <Text variant="label" className="font-medium">
            Calificación
          </Text>
          <StarRatingInput value={rating} onChange={setRating} disabled={mutation.isPending} />
        </View>

        <View className="gap-1.5">
          <Text variant="label" className="font-medium">
            Comentario (opcional)
          </Text>
          <Textarea
            value={comment}
            onChangeText={setComment}
            maxLength={1000}
            placeholder="Contá tu experiencia…"
          />
        </View>

        <Checkbox
          checked={isPublic}
          onChange={setIsPublic}
          label="Mostrar mi reseña en el perfil público"
        />
      </View>
    </Sheet>
  );
}
