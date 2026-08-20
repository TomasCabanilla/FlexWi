import { api } from "./client";
import type {
  GamificationSummary,
  PointsTransaction,
  Reward,
  RewardRedemption,
  RewardType,
  WheelSpinResult,
} from "./types";

export interface CreateRewardInput {
  name: string;
  pointsCost: number;
  rewardType: RewardType;
  discountPct?: number;
  value?: number;
  isActive?: boolean;
}

export const gamificationApi = {
  me: () => api.get<GamificationSummary>("/gamification/me").then((r) => r.data),
  history: () => api.get<PointsTransaction[]>("/gamification/me/history").then((r) => r.data),
  rewards: () => api.get<Reward[]>("/gamification/rewards").then((r) => r.data),
  redeem: (id: string) =>
    api.post<RewardRedemption>(`/gamification/rewards/${id}/redeem`).then((r) => r.data),
  myRedemptions: () =>
    api.get<RewardRedemption[]>("/gamification/me/redemptions").then((r) => r.data),
  spinWheel: () => api.post<WheelSpinResult>("/gamification/wheel/spin").then((r) => r.data),

  adminRewards: () => api.get<Reward[]>("/gamification/admin/rewards").then((r) => r.data),
  adminCreateReward: (input: CreateRewardInput) =>
    api.post<Reward>("/gamification/admin/rewards", input).then((r) => r.data),
  adminUpdateReward: (id: string, input: Partial<CreateRewardInput>) =>
    api.patch<Reward>(`/gamification/admin/rewards/${id}`, input).then((r) => r.data),
  adminDeactivateReward: (id: string) =>
    api.delete<Reward>(`/gamification/admin/rewards/${id}`).then((r) => r.data),
  adminLiability: () =>
    api
      .get<{
        outstandingPoints: number;
        breakagePct: number;
        pointValueArs: number;
        estimatedLiabilityArs: number;
      }>("/gamification/admin/liability")
      .then((r) => r.data),
};
