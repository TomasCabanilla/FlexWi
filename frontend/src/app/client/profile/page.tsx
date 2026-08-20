"use client";

import { useMutation } from "@tanstack/react-query";
import { BadgeCheck, LocateFixed, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { RequestRoleCard } from "@/components/shared/request-role-card";
import { Spinner } from "@/components/shared/loading";
import { apiErrorMessage, useAuth } from "@/lib/auth/auth-context";
import { usersApi } from "@/lib/api/auth";
import { roleLabels } from "@/lib/status-meta";

export default function ClientProfilePage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [birthdate, setBirthdate] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [locating, setLocating] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      usersApi.updateClientProfile({
        birthdate: birthdate || undefined,
        refLatitude: lat ? Number(lat) : undefined,
        refLongitude: lng ? Number(lng) : undefined,
      }),
    onSuccess: () => toast.success("Perfil actualizado"),
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  function useMyLocation() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => setLocating(false),
    );
  }

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  if (!user) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title="Mi cuenta" description="Tus datos y preferencias." />

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Datos personales</h2>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground">Nombre</p>
              <p className="font-medium">
                {user.firstName} {user.lastName}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Rol actual</p>
              <p className="font-medium">{roleLabels[user.activeRole]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Email:</span>
            <span className="font-medium">{user.email}</span>
            {user.emailVerified ? (
              <Badge variant="outline" className="gap-1 border-transparent bg-success/15 text-success">
                <BadgeCheck className="size-3.5" /> Verificado
              </Badge>
            ) : (
              <Badge variant="outline" className="border-transparent bg-warning/20 text-warning-foreground">
                Sin verificar
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Ubicación de referencia</h2>
          <p className="text-sm text-muted-foreground">
            La usamos para proponerte el local más cercano cuando reservás un turno.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField label="Fecha de nacimiento" htmlFor="birthdate">
            <Input id="birthdate" type="date" value={birthdate} onChange={(e) => setBirthdate(e.target.value)} />
          </FormField>
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Coordenadas</p>
            <Button type="button" variant="ghost" size="sm" onClick={useMyLocation} disabled={locating}>
              {locating ? <Spinner /> : <LocateFixed className="size-3.5" />}
              Usar mi ubicación
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Latitud" value={lat} onChange={(e) => setLat(e.target.value)} />
            <Input placeholder="Longitud" value={lng} onChange={(e) => setLng(e.target.value)} />
          </div>
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Spinner /> : null}
            Guardar
          </Button>
        </CardContent>
      </Card>

      <RequestRoleCard />

      <Button variant="outline" className="w-full" onClick={handleLogout}>
        <LogOut className="size-4" /> Cerrar sesión
      </Button>
    </div>
  );
}
