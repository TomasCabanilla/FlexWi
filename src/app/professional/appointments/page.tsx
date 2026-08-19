"use client";

import { useQuery } from "@tanstack/react-query";
import { IncomingAppointmentRow } from "@/components/professional/incoming-appointment-row";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading";
import { PageHeader } from "@/components/shared/page-header";
import { appointmentsApi } from "@/lib/api/appointments";

export default function IncomingAppointmentsPage() {
  const query = useQuery({ queryKey: ["appointments", "incoming"], queryFn: () => appointmentsApi.incoming() });

  return (
    <div className="space-y-6">
      <PageHeader title="Solicitudes de turno" description="Clientes esperando que elijas dónde atenderlos." />
      {query.isLoading ? (
        <ListSkeleton count={4} />
      ) : !query.data || query.data.length === 0 ? (
        <EmptyState  title="No tenés solicitudes pendientes" description="Cuando un cliente te pida turno, va a aparecer acá." />
      ) : (
        <div className="space-y-2">
          {query.data.map((appt) => (
            <IncomingAppointmentRow key={appt.id} appt={appt} />
          ))}
        </div>
      )}
    </div>
  );
}
