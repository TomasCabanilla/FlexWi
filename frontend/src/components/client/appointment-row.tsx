import { ChevronRight, MapPin } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { appointmentStatusMeta } from "@/lib/status-meta";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Appointment } from "@/lib/api/types";

export function AppointmentRow({ appt }: { appt: Appointment }) {
  const proName = appt.professional
    ? `${appt.professional.user.firstName} ${appt.professional.user.lastName}`
    : "Profesional";

  return (
    <Link
      href={`/client/appointments/${appt.id}`}
      className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5 transition-colors hover:bg-muted/40"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{proName}</p>
          <StatusBadge map={appointmentStatusMeta} status={appt.status} />
        </div>
        <p className="text-xs text-muted-foreground">{formatDateTime(appt.startDatetime)}</p>
        {appt.proposedVenue ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3" /> {appt.proposedVenue.name}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {(appt.services ?? []).map((s) => s.nameSnapshot).join(", ")}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <p className="text-sm font-semibold">{formatMoney(appt.totalAmount)}</p>
        <ChevronRight className="size-4 text-muted-foreground" />
      </div>
    </Link>
  );
}
