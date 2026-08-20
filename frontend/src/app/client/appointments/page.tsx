"use client";

import { useQuery } from "@tanstack/react-query";
import { AppointmentRow } from "@/components/client/appointment-row";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { LinkButton } from "@/components/shared/link-button";
import { appointmentsApi } from "@/lib/api/appointments";

export default function ClientAppointmentsPage() {
  const query = useQuery({ queryKey: ["appointments", "mine"], queryFn: () => appointmentsApi.mine() });

  return (
    <div className="space-y-6">
      <PageHeader title="Mis turnos" description="Todos tus turnos, pasados y por venir." />
      {query.isLoading ? (
        <ListSkeleton count={5} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState
          
          title="Todavía no tenés turnos"
          description="Buscá a tu profesional de confianza y pedí tu primer turno."
          action={<LinkButton href="/client/explore">Buscar profesional</LinkButton>}
        />
      ) : (
        <div className="space-y-2">
          {query.data.map((appt) => (
            <AppointmentRow key={appt.id} appt={appt} />
          ))}
        </div>
      )}
    </div>
  );
}
