import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, usersApi, type RegisterInput } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/client";
import { onLogout, tokenStore } from "@/lib/api/token-store";
import type { MeResponse, UserRole } from "@/lib/api/types";

interface AuthContextValue {
  user: MeResponse | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasApprovedRole: (role: UserRole) => boolean;
  hasPendingRole: (role: UserRole) => boolean;
  login: (email: string, password: string) => Promise<MeResponse>;
  register: (input: RegisterInput) => Promise<{ message: string }>;
  logout: () => Promise<void>;
  refetchUser: () => Promise<MeResponse | null>;
  switchActiveRole: (role: Exclude<UserRole, "ADMIN">) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const queryClient = useQueryClient();

  const loadUser = useCallback(async (): Promise<MeResponse | null> => {
    if (!tokenStore.getAccessToken()) {
      setUser(null);
      return null;
    }
    try {
      const me = await usersApi.me();
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    // Hidratamos los tokens del almacenamiento seguro ANTES de pedir /users/me: si no,
    // el primer arranque siempre parecería sesión cerrada.
    void tokenStore.hydrate().then(() => loadUser().finally(() => setIsLoading(false)));
    return onLogout(() => setUser(null));
  }, [loadUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await authApi.login({ email, password });
      tokenStore.setTokens(tokens.accessToken, tokens.refreshToken);
      const me = await loadUser();
      if (!me) throw new Error("No pudimos cargar tu cuenta");
      return me;
    },
    [loadUser],
  );

  const register = useCallback((input: RegisterInput) => authApi.register(input), []);

  const logout = useCallback(async () => {
    const refreshToken = tokenStore.getRefreshToken();
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        // best-effort: igual limpiamos el estado local
      }
    }
    tokenStore.clear();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const switchActiveRole = useCallback(
    async (role: Exclude<UserRole, "ADMIN">) => {
      await usersApi.setActiveRole(role);
      await loadUser();
    },
    [loadUser],
  );

  const hasApprovedRole = useCallback(
    (role: UserRole) => (user?.roles ?? []).some((r) => r.role === role && r.status === "APPROVED"),
    [user],
  );

  const hasPendingRole = useCallback(
    (role: UserRole) => (user?.roles ?? []).some((r) => r.role === role && r.status === "PENDING"),
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: !!user,
      hasApprovedRole,
      hasPendingRole,
      login,
      register,
      logout,
      refetchUser: loadUser,
      switchActiveRole,
    }),
    [
      user,
      isLoading,
      hasApprovedRole,
      hasPendingRole,
      login,
      register,
      logout,
      loadUser,
      switchActiveRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}

export { apiErrorMessage };
