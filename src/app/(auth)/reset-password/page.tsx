"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { LinkButton } from "@/components/shared/link-button";
import { Spinner } from "@/components/shared/loading";
import { authApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { passwordSchema } from "@/lib/validation";

const schema = z
  .object({ newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { message: "Las contraseñas no coinciden", path: ["confirm"] });
type FormValues = z.infer<typeof schema>;

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    if (!token) {
      setServerError("Falta el token del link. Pedí uno nuevo desde 'Olvidé mi contraseña'.");
      return;
    }
    setServerError(null);
    try {
      await authApi.resetPassword(token, values.newPassword);
      setDone(true);
    } catch (err) {
      setServerError(apiErrorMessage(err, "El link no es válido o ya venció."));
    }
  }

  if (done) {
    return (
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
            <CircleCheck className="size-6" />
          </div>
          <CardTitle>Contraseña actualizada</CardTitle>
          <CardDescription>Ya podés iniciar sesión con tu nueva contraseña.</CardDescription>
        </CardHeader>
        <CardContent>
          <LinkButton href="/login" className="w-full">
            Ir a iniciar sesión
          </LinkButton>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Nueva contraseña</CardTitle>
        <CardDescription>Elegí una contraseña nueva para tu cuenta.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField
            label="Nueva contraseña"
            htmlFor="newPassword"
            error={errors.newPassword?.message}
            hint="Mínimo 10 caracteres, con letras y números"
          >
            <Input id="newPassword" type="password" autoComplete="new-password" {...register("newPassword")} />
          </FormField>
          <FormField label="Confirmar contraseña" htmlFor="confirm" error={errors.confirm?.message}>
            <Input id="confirm" type="password" autoComplete="new-password" {...register("confirm")} />
          </FormField>
          {serverError ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{serverError}</p>
          ) : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Spinner /> : null}
            Guardar contraseña
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
