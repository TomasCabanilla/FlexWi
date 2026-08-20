import { api } from "./client";
import type { ProRewardsSummary, RentalCreditLedgerEntry } from "./types";

export const proRewardsApi = {
  me: () => api.get<ProRewardsSummary>("/pro-rewards/me").then((r) => r.data),
  myLedger: () => api.get<RentalCreditLedgerEntry[]>("/pro-rewards/me/ledger").then((r) => r.data),
};
