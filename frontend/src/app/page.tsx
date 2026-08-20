"use client";

import {
  ArrowRight,
  Building2,
  CalendarCheck,
  MapPin,
  Menu,
  ShieldCheck,
  Split,
  Star,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Flexi } from "@/components/brand/flexi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { LinkButton } from "@/components/shared/link-button";
import { useAuth } from "@/lib/auth/auth-context";
import { roleBasePath } from "@/components/layout/nav-config";

function SiteHeader() {
  const { isAuthenticated, user, isLoading } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="FlexWi — inicio">
          <Flexi className="h-9 w-auto text-primary" />
          <span className="text-[19px] font-bold tracking-[-0.03em]">FlexWi</span>
        </Link>

        <div className="hidden items-center gap-2 sm:flex">
          {!isLoading && isAuthenticated && user ? (
            <LinkButton href={roleBasePath[user.activeRole]}>Ir a mi panel</LinkButton>
          ) : (
            <>
              <LinkButton href="/login" variant="ghost">
                Iniciar sesión
              </LinkButton>
              <LinkButton href="/register">Empezar gratis</LinkButton>
            </>
          )}
        </div>

        <Button variant="ghost" size="icon" className="sm:hidden" aria-label="Menú" onClick={() => setOpen(true)}>
          <Menu className="size-5" />
        </Button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl p-5 pb-8">
          <SheetTitle className="pb-4 text-left">FlexWi</SheetTitle>
          <div className="flex flex-col gap-2">
            {!isLoading && isAuthenticated && user ? (
              <LinkButton href={roleBasePath[user.activeRole]} size="lg" className="w-full">
                Ir a mi panel
              </LinkButton>
            ) : (
              <>
                <LinkButton href="/register" size="lg" className="w-full">
                  Empezar gratis
                </LinkButton>
                <LinkButton href="/login" size="lg" variant="outline" className="w-full">
                  Iniciar sesión
                </LinkButton>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}

const audiences = [
  {
    icon: Users,
    tag: "Para clientes",
    title: "Reservá con tu profesional de confianza",
    text: "Buscá por cercanía en el mapa, mirá reseñas reales y reservá el horario exacto que te sirve.",
    points: ["Profesionales cerca tuyo", "Precio claro antes de reservar", "Puntos en cada visita"],
  },
  {
    icon: MapPin,
    tag: "Para profesionales",
    title: "Atendé donde te quede cómodo",
    text: "Alquilá un sillón o consultorio por hora, sin alquiler fijo ni contratos largos.",
    points: ["Espacios libres en el mapa", "Pagás solo las horas que usás", "Tu perfil público con reseñas"],
  },
  {
    icon: Building2,
    tag: "Para dueños",
    title: "Que tus espacios vacíos generen",
    text: "Publicá los horarios ociosos de tu local y cobrá automático por cada bloque usado.",
    points: ["Publicás en minutos", "Cobro automático", "Métricas de ocupación"],
  },
];

const steps = [
  { icon: MapPin, title: "Buscá cerca tuyo", text: "Abrí el mapa y mirá quién atiende en tu zona, con precios y reseñas." },
  { icon: CalendarCheck, title: "Elegí día y hora", text: "Reservás el horario exacto. El profesional confirma dónde te atiende." },
  { icon: Star, title: "Listo, a disfrutar", text: "Al terminar sumás puntos y dejás tu reseña." },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_-10%,color-mix(in_oklch,var(--primary),transparent_88%),transparent)]" />
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="secondary" className="mb-5 rounded-full px-3 py-1">
              Red inteligente de espacios flexibles
            </Badge>
            <h1 className="text-[34px] font-bold leading-[1.08] tracking-[-0.035em] sm:text-6xl">
              Tu profesional de confianza,
              <br className="hidden sm:block" />{" "}
              <span className="text-primary">esté donde esté</span>
            </h1>
            <p className="mx-auto mt-5 max-w-lg text-[16px] leading-relaxed text-muted-foreground sm:text-lg">
              Encontrá profesionales cerca tuyo y reservá turno en minutos. Y si sos profesional,
              alquilá un espacio por hora sin atarte a un alquiler fijo.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <LinkButton href="/register" size="lg" className="w-full rounded-xl sm:w-auto">
                Empezar gratis <ArrowRight className="size-4" />
              </LinkButton>
              <LinkButton href="/login" size="lg" variant="outline" className="w-full rounded-xl sm:w-auto">
                Ya tengo cuenta
              </LinkButton>
            </div>
          </div>
        </div>
      </section>

      {/* Cómo funciona */}
      <section className="border-y border-border bg-muted/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="text-center text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
            Reservar es así de simple
          </h2>
          <div className="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-6">
            {steps.map((s, i) => (
              <div key={s.title} className="relative text-center sm:text-left">
                <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-background text-primary shadow-card ring-1 ring-border sm:mx-0">
                  <s.icon className="size-5" />
                </div>
                <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                  Paso {i + 1}
                </p>
                <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tres públicos */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl">Una plataforma, tres formas de usarla</h2>
        </div>
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {audiences.map((a) => (
            <div
              key={a.title}
              className="rounded-3xl border border-border bg-card p-6 shadow-card transition-shadow hover:shadow-card-hover"
            >
              <div className="flex size-11 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                <a.icon className="size-5" />
              </div>
              <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-primary">{a.tag}</p>
              <h3 className="mt-1.5 text-xl font-semibold leading-snug">{a.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{a.text}</p>
              <ul className="mt-4 space-y-2">
                {a.points.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-[14px]">
                    <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Confianza */}
      <section className="border-t border-border bg-muted/40">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:grid-cols-3 sm:px-6">
          {[
            { icon: ShieldCheck, t: "Sin superposiciones", d: "Cada reserva se valida a nivel base de datos: dos personas no pueden tomar el mismo horario." },
            { icon: Split, t: "Pagos transparentes", d: "Cada parte cobra en su propia cuenta. La plataforma no retiene fondos de terceros." },
            { icon: Star, t: "Reseñas reales", d: "Solo puede reseñar quien tuvo un turno completado. Sin reseñas compradas." },
          ].map((f) => (
            <div key={f.t} className="flex gap-3">
              <f.icon className="mt-0.5 size-5 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">{f.t}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{f.d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA final */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
        <div className="rounded-3xl bg-foreground px-6 py-12 text-center text-background sm:px-12 sm:py-16">
          <h2 className="text-2xl font-bold tracking-[-0.025em] sm:text-4xl">¿Arrancamos?</h2>
          <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed opacity-75 sm:text-base">
            Crear tu cuenta es gratis. Después elegís si querés reservar turnos, atender o publicar tu local.
          </p>
          <LinkButton
            href="/register"
            size="lg"
            className="mt-7 w-full rounded-xl bg-background text-foreground hover:bg-background/90 sm:w-auto"
          >
            Crear mi cuenta <ArrowRight className="size-4" />
          </LinkButton>
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-[13px] text-muted-foreground sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} FlexWi · Proyecto de tesis</p>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-foreground">
              Iniciar sesión
            </Link>
            <Link href="/register" className="hover:text-foreground">
              Crear cuenta
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
