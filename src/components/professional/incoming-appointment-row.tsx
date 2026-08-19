import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { appointmentStatusMeta } from "@/lib/status-meta";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Appointment } from "@/lib/api/types";

export function IncomingAppointmentRow({ appt }: { appt: Appointment }) {
  const clientName = appt.client?.user.firstName ?? "Cliente";

  return (
    <Link
      href={`/professional/appointments/${appt.id}`}
      className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5 transition-colors hover:bg-muted/40"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{clientName}</p>
          <StatusBadge map={appointmentStatusMeta} status={appt.status} />
        </div>
        <p className="text-xs text-muted-foreground">{formatDateTime(appt.startDatetime)}</p>
        <p className="text-xs text-muted-foreground">{(appt.services ?? []).map((s) => s.nameSnapshot).join(", ")}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <p className="text-sm font-semibold">{formatMoney(appt.totalAmount)}</p>
        <ChevronRight className="size-4 text-muted-foreground" />
      </div>
    </Link>
  );
}
