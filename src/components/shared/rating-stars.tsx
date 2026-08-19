import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function RatingStars({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" }) {
  const full = Math.round(rating);
  const iconSize = size === "sm" ? "size-3.5" : "size-4.5";
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={cn(iconSize, i < full ? "fill-warning text-warning" : "fill-none text-muted-foreground/40")}
        />
      ))}
    </div>
  );
}
