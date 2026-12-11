import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChallengeSettings,
  CheatAdminView,
  CombatSettings,
  GoogleSignInChange,
  GoogleSignInView,
  RewardTierEntry,
  TutorialSettings,
} from '@heist/shared';
import { api } from './client';

export function useChallengeSettings() {
  return useQuery({
    queryKey: ['config', 'settings'],
    queryFn: async () =>
      (
        await api<{ challenges: { current: ChallengeSettings; defaults: ChallengeSettings } }>(
          '/config/settings',
        )
      ).challenges,
  });
}

export function useSaveChallengeSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: Partial<ChallengeSettings>) =>
      api<{ challenges: ChallengeSettings }>('/config/settings', {
        method: 'PUT',
        body: { challenges: changes },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config'] }),
  });
}

export function useRewardMap() {
  return useQuery({
    queryKey: ['config', 'rewards'],
    queryFn: async () => (await api<{ rewards: RewardTierEntry[] }>('/config/reward-map')).rewards,
  });
}

export function useSaveRewardMap() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (rewards: { key: string; min: number; max: number }[]) =>
      api<{ rewards: RewardTierEntry[] }>('/config/reward-map', {
        method: 'PUT',
        body: { rewards },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config'] }),
  });
}

export function useCombatSettings() {
  return useQuery({
    queryKey: ['config', 'combat'],
    queryFn: async () =>
      (
        await api<{ combat: { current: CombatSettings; defaults: CombatSettings } }>(
          '/config/combat',
        )
      ).combat,
  });
}

export function useSaveCombatSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: Partial<CombatSettings>) =>
      api<{ combat: CombatSettings }>('/config/combat', {
        method: 'PUT',
        body: { combat: changes },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config'] }),
  });
}

export function useTutorialSettings() {
  return useQuery({
    queryKey: ['config', 'tutorial'],
    queryFn: async () =>
      (
        await api<{ tutorial: { current: TutorialSettings; defaults: TutorialSettings } }>(
          '/config/tutorial',
        )
      ).tutorial,
  });
}

export function useSaveTutorialSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: Partial<TutorialSettings>) =>
      api<{ tutorial: TutorialSettings }>('/config/tutorial', {
        method: 'PUT',
        body: { tutorial: changes },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config'] }),
  });
}

export type SectionName =
  | 'heist'
  | 'vehicles'
  | 'atmosphere'
  | 'city'
  | 'rewardIcons'
  | 'names'
  | 'analytics'
  | 'dialects'
  | 'privacy'
  | 'progression'
  | 'modes'
  | 'story'
  | 'cityDb';
export type SectionData = { current: Record<string, unknown>; defaults: Record<string, unknown> };

/** Heist rules, cars, time of day or the city: plain numbers, edited by one generic card. */
export function useSection(name: SectionName) {
  return useQuery({
    queryKey: ['config', name],
    queryFn: async () => (await api<Record<SectionName, SectionData>>(`/config/${name}`))[name],
  });
}

export function useSaveSection(name: SectionName) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: Record<string, unknown>) =>
      api<Record<string, unknown>>(`/config/${name}`, {
        method: 'PUT',
        body: { [name]: changes },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config'] }),
  });
}

export interface CheatChanges extends Partial<Omit<CheatAdminView, 'codeSet'>> {
  /** A new code; sent once, stored only as a hash. */
  newCode?: string;
}

export function useCheatSettings() {
  return useQuery({
    queryKey: ['config', 'cheat'],
    queryFn: async () =>
      (await api<{ cheat: { current: CheatAdminView; defaults: CheatAdminView } }>('/config/cheat'))
        .cheat,
  });
}

export function useSaveCheatSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: CheatChanges) =>
      api<{ cheat: CheatAdminView }>('/config/cheat', { method: 'PUT', body: { cheat: changes } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config'] }),
  });
}

export function useGoogleSignIn() {
  return useQuery({
    queryKey: ['config', 'google-sign-in'],
    queryFn: async () =>
      (await api<{ googleSignIn: GoogleSignInView }>('/config/google-sign-in')).googleSignIn,
  });
}

export function useSaveGoogleSignIn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: GoogleSignInChange) =>
      api<{ googleSignIn: GoogleSignInView }>('/config/google-sign-in', {
        method: 'PUT',
        body: { googleSignIn: change },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['config', 'google-sign-in'] }),
  });
}
