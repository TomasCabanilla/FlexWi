import { api } from "./client";
import type { SellerAccountInfo } from "./types";

export const paymentsApi = {
  getOAuthLink: () => api.get<{ url: string }>("/payments/oauth/link").then((r) => r.data),
  mySellerAccount: () =>
    api.get<SellerAccountInfo>("/payments/me/seller-account").then((r) => r.data),
};
