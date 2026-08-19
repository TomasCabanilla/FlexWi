"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { LinkButton } from "@/components/shared/link-button";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage, useAuth } from "@/lib/auth/auth-context";
import { emailSchema, passwordSchema, phoneSchema } from "@/lib/validation";

const schema = z.object({
  firstName: z.string().trim().min(1, "Requerido").max(80),
  lastName: z.string().trim().min(1, "Requerido").max(80),
  email: emailSchema,
  password: passwordSchema,
  phone: phoneSchema,
  dni: z.string().trim().max(20).optional().or(z.literal("")),
});
type FormValues = z.infer<typeof schema>;

export default function RegisterPage() {
  const { register: doRegister } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      await doRegister({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        password: values.password,
        phone: values.phone || undefined,
        dni: values.dni || undefined,
      });
      setDone(true);
    } catch (err) {
      setServerError(apiErrorMessage(err, "No pudimos completar el registro."));
    }
  }

  if (done) {
    return (
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
            <MailCheck className="size-6" />
          </div>
          <CardTitle>Revisá tu email</CardTitle>
          <CardDescription>
            Te mandamos un link para verificar tu cuenta. Después podés iniciar sesión.
          </CardDescription>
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
        <CardTitle className="text-xl">Creá tu cuenta</CardTitle>
        <CardDescription>
          Te registrás como cliente. Después podés pedir acceso como profesional o dueño de local.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Nombre" htmlFor="firstName" error={errors.firstName?.message}>
              <Input id="firstName" autoComplete="given-name" {...register("firstName")} />
            </FormField>
            <FormField label="Apellido" htmlFor="lastName" error={errors.lastName?.message}>
              <Input id="lastName" autoComplete="family-name" {...register("lastName")} />
            </FormField>
          </div>
          <FormField label="Email" htmlFor="email" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" placeholder="vos@ejemplo.com" {...register("email")} />
          </FormField>
          <FormField
            label="Contraseña"
            htmlFor="password"
            error={errors.password?.message}
            hint="Mínimo 10 caracteres, con letras y números"
          >
            <Input id="password" type="password" autoComplete="new-password" {...register("password")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Teléfono (opcional)" htmlFor="phone" error={errors.phone?.message}>
              <Input id="phone" placeholder="+5491123456789" {...register("phone")} />
            </FormField>
            <FormField label="DNI (opcional)" htmlFor="dni" error={errors.dni?.message}>
              <Input id="dni" {...register("dni")} />
            </FormField>
          </div>
          {serverError ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{serverError}</p>
          ) : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Spinner /> : null}
            Crear cuenta
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          ¿Ya tenés cuenta?{" "}
          <Link href="/login" className="font-medium text-primary hover:underline">
            Iniciá sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
