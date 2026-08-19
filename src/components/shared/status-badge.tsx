import { Badge } from "@/components/ui/badge";
import { meta, type StatusMeta } from "@/lib/status-meta";
import { cn } from "@/lib/utils";

export function StatusBadge({
  map,
  status,
  className,
}: {
  map: Record<string, StatusMeta>;
  status: string;
  className?: string;
}) {
  const m = meta(map, status);
  return (
    <Badge variant="outline" className={cn(m.className, className)}>
      {m.label}
    </Badge>
  );
}
