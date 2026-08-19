import {
  BadgePercent,
  Building2,
  CalendarClock,
  CircleGauge,
  ClipboardList,
  Compass,
  FileCheck2,
  Gavel,
  Gift,
  Heart,
  LayoutGrid,
  ListChecks,
  Puzzle,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Star,
  Tags,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/lib/api/types";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Etiqueta corta para la barra inferior de mobile (donde no entra el label largo). */
  shortLabel?: string;
  /** Aparece en la barra inferior de mobile; el resto queda en "Más". */
  primary?: boolean;
}

export const clientNav: NavItem[] = [
  { label: "Inicio", href: "/client", icon: CircleGauge, primary: true },
  { label: "Explorar", href: "/client/explore", icon: Compass, primary: true },
  { label: "Mis turnos", href: "/client/appointments", icon: CalendarClock, shortLabel: "Turnos", primary: true },
  { label: "Favoritos", href: "/client/favorites", icon: Heart, primary: true },
  { label: "Puntos y premios", href: "/client/rewards", icon: Gift, shortLabel: "Premios", primary: true },
  { label: "Mi cuenta", href: "/client/profile", icon: UserCog },
];

export const professionalNav: NavItem[] = [
  { label: "Inicio", href: "/professional", icon: CircleGauge, primary: true },
  { label: "Solicitudes", href: "/professional/appointments", icon: ClipboardList, primary: true },
  { label: "Buscar espacios", href: "/professional/spaces", icon: Search, shortLabel: "Espacios", primary: true },
  { label: "Mis alquileres", href: "/professional/rentals", icon: LayoutGrid, shortLabel: "Alquileres", primary: true },
  { label: "Mi perfil público", href: "/professional/profile", icon: Sparkles, shortLabel: "Perfil", primary: true },
  { label: "Documentos", href: "/professional/documents", icon: FileCheck2 },
  { label: "Promociones", href: "/professional/promotions", icon: BadgePercent },
  { label: "Premios", href: "/professional/rewards", icon: Star },
  { label: "Reseñas", href: "/professional/reviews", icon: ListChecks },
  { label: "Analíticas", href: "/professional/analytics", icon: ScrollText },
];

export const ownerNav: NavItem[] = [
  { label: "Inicio", href: "/owner", icon: CircleGauge, primary: true },
  { label: "Mis locales", href: "/owner/venues", icon: Building2, shortLabel: "Locales", primary: true },
  { label: "Promociones", href: "/owner/promotions", icon: BadgePercent, shortLabel: "Promos", primary: true },
  { label: "Disputas", href: "/owner/disputes", icon: Gavel, primary: true },
  { label: "Analíticas", href: "/owner/analytics", icon: ScrollText, shortLabel: "Datos", primary: true },
  { label: "Documentos", href: "/owner/documents", icon: FileCheck2 },
];

export const adminNav: NavItem[] = [
  { label: "Inicio", href: "/admin", icon: CircleGauge, primary: true },
  { label: "Usuarios", href: "/admin/users", icon: Users, primary: true },
  { label: "Solicitudes de rol", href: "/admin/roles", icon: UserCog, shortLabel: "Roles", primary: true },
  { label: "Verificación KYC", href: "/admin/kyc", icon: Shield, shortLabel: "KYC", primary: true },
  { label: "Disputas", href: "/admin/disputes", icon: Gavel, primary: true },
  { label: "Categorías", href: "/admin/categories", icon: Tags },
  { label: "Recompensas", href: "/admin/rewards", icon: Puzzle },
  { label: "Auditoría", href: "/admin/audit-log", icon: ScrollText },
];

export const navByRole: Record<UserRole, NavItem[]> = {
  CLIENT: clientNav,
  PROFESSIONAL: professionalNav,
  OWNER: ownerNav,
  ADMIN: adminNav,
};

export const roleBasePath: Record<UserRole, string> = {
  CLIENT: "/client",
  PROFESSIONAL: "/professional",
  OWNER: "/owner",
  ADMIN: "/admin",
};

/** Qué rol exige cada sección, deducido del prefijo de la ruta. */
export function roleForPath(path: string): UserRole | null {
  const entry = (Object.entries(roleBasePath) as [UserRole, string][]).find(
    ([, base]) => path === base || path.startsWith(`${base}/`),
  );
  return entry ? entry[0] : null;
}

/**
 * A dónde mandar al usuario después de iniciar sesión.
 *
 * El `?next=` solo se respeta si además tiene ese rol aprobado. Sin este chequeo, un dueño
 * que había quedado en `/login?next=/professional` (porque el guard lo rebotó antes de
 * loguearse) aterrizaba en la sección de profesional y veía "un admin tiene que aprobar tu
 * acceso como profesional" — que es cierto, pero no es lo que vino a hacer.
 */
export function landingPathAfterLogin(
  user: { activeRole: UserRole; roles: { role: UserRole; status: string }[] },
  next: string | null,
): string {
  const home = roleBasePath[user.activeRole] ?? "/";
  if (!next || !next.startsWith("/") || next.startsWith("//")) return home;

  const needed = roleForPath(next);
  if (!needed) return next; // ruta pública (perfil de un pro, landing, etc.)

  const approved = user.roles.some((r) => r.role === needed && r.status === "APPROVED");
  return approved ? next : home;
}
