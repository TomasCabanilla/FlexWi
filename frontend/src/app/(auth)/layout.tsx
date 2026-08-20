import Link from "next/link";
import { Sparkles } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_20%_-10%,color-mix(in_oklch,var(--primary),transparent_88%),transparent_45%),radial-gradient(circle_at_100%_10%,color-mix(in_oklch,var(--primary),transparent_92%),transparent_40%)]" />
      <header className="flex items-center justify-center py-8">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-4.5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">FlexWi</span>
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16">{children}</main>
    </div>
  );
}
