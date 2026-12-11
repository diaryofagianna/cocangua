import type { BotDifficulty } from './rules.ts';

export interface PlayerProfile {
  displayName: string;
  botDifficulty: BotDifficulty;
  gamesPlayed: number;
  wins: number;
  kicks: number;
}

const PROFILE_STORAGE_KEY = 'co_ca_ngua_profile';

export const DEFAULT_PLAYER_PROFILE: PlayerProfile = {
  displayName: '',
  botDifficulty: 'smart',
  gamesPlayed: 0,
  wins: 0,
  kicks: 0,
};

export function readPlayerProfile(): PlayerProfile {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_PLAYER_PROFILE };
    }
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_PROFILE };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_PLAYER_PROFILE };
    }
    return {
      displayName:
        typeof parsed.displayName === 'string'
          ? parsed.displayName.slice(0, 24)
          : '',
      botDifficulty:
        parsed.botDifficulty === 'casual' ? 'casual' : 'smart',
      gamesPlayed:
        typeof parsed.gamesPlayed === 'number' && parsed.gamesPlayed >= 0
          ? Math.floor(parsed.gamesPlayed)
          : 0,
      wins:
        typeof parsed.wins === 'number' && parsed.wins >= 0
          ? Math.floor(parsed.wins)
          : 0,
      kicks:
        typeof parsed.kicks === 'number' && parsed.kicks >= 0
          ? Math.floor(parsed.kicks)
          : 0,
    };
  } catch {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
}

export function writePlayerProfile(profile: PlayerProfile): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function recordMatchOutcome(won: boolean, kicks: number): PlayerProfile {
  const current = readPlayerProfile();
  const next: PlayerProfile = {
    ...current,
    gamesPlayed: current.gamesPlayed + 1,
    wins: current.wins + (won ? 1 : 0),
    kicks: current.kicks + Math.max(0, Math.floor(kicks)),
  };
  writePlayerProfile(next);
  return next;
}
