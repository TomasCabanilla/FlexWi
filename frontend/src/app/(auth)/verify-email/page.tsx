"use client";

import { CircleAlert, MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LinkButton } from "@/components/shared/link-button";
import { PageSpinner } from "@/components/shared/loading";
import { authApi } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setState("error");
      setError("Falta el token de verificación. Revisá el link de tu email.");
      return;
    }
    authApi
      .verifyEmail(token)
      .then(() => setState("ok"))
      .catch((err) => {
        setState("error");
        setError(apiErrorMessage(err, "El link no es válido o ya venció."));
      });
  }, [token]);

  if (state === "loading") return <PageSpinner />;

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="items-center text-center">
        <div
          className={
            state === "ok"
              ? "mb-2 flex size-12 items-center justify-center rounded-full bg-success/15 text-success"
              : "mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"
          }
        >
          {state === "ok" ? <MailCheck className="size-6" /> : <CircleAlert className="size-6" />}
        </div>
        <CardTitle>{state === "ok" ? "Email verificado" : "No pudimos verificar tu email"}</CardTitle>
        <CardDescription>{state === "ok" ? "Ya podés iniciar sesión con tu cuenta." : error}</CardDescription>
      </CardHeader>
      <CardContent>
        <LinkButton href="/login" className="w-full">
          Ir a iniciar sesión
        </LinkButton>
      </CardContent>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailInner />
    </Suspense>
  );
}
