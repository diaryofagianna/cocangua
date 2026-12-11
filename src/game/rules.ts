import {
  CLOCKWISE_SEATS,
  SEAT_THEMES,
  getGlobalTrackIndex,
  type SeatIndex,
} from './boardGeometry.ts';
import { DEFAULT_SEAT_CHARACTERS, type CharacterId } from './characters.ts';

export type DiceMode = 'two' | 'one';
export type SeatControl = 'human' | 'bot' | 'off';
export type TurnPhase = 'ROLL' | 'MOVE' | 'NO_MOVES' | 'GAME_OVER';
export type HorseZone = 'STABLE' | 'TRACK' | 'FINISH';

export interface Horse {
  id: number; // 0..3
  seat: SeatIndex;
  zone: HorseZone;
  /**
   * -1 when STABLE;
   * 0..51 when TRACK (relative steps from startTrackIndex; 51 is gate/cua chuong);
   * 1..6 when FINISH (numbered finish cells 1..6).
   */
  progress: number;
}

export interface PlayerConfig {
  seat: SeatIndex;
  name: string;
  control: SeatControl;
  character?: CharacterId;
}

export interface MoveOption {
  horseId: number;
  seat: SeatIndex;
  kind: 'DEPLOY' | 'TRACK_MOVE' | 'ENTER_FINISH' | 'CLIMB_FINISH';
  dieIndices: number[]; // indices in remainingDice used
  steps: number;
  fromZone: HorseZone;
  fromProgress: number;
  toZone: HorseZone;
  toProgress: number;
  kicks: { seat: SeatIndex; horseId: number } | null;
}

export interface GameLogEntry {
  id: number;
  seat: SeatIndex;
  message: string;
  type: 'roll' | 'deploy' | 'move' | 'kick' | 'finish' | 'win' | 'skip';
}

export interface GameStats {
  turns: number;
  kicksBySeat: Record<SeatIndex, number>;
}

export interface GameState {
  diceMode: DiceMode;
  players: Record<SeatIndex, PlayerConfig>;
  horses: Record<SeatIndex, Horse[]>;
  currentSeat: SeatIndex;
  phase: TurnPhase;
  lastDice: number[];
  remainingDice: number[];
  grantedBonusRoll: boolean;
  consecutiveBonusRolls: number;
  winner: SeatIndex | null;
  logs: GameLogEntry[];
  nextLogId: number;
  stats: GameStats;
}

export const WINNING_FINISH_SLOTS = [3, 4, 5, 6] as const;

export function createInitialPlayers(
  overrides?: Partial<Record<SeatIndex, Partial<PlayerConfig>>>
): Record<SeatIndex, PlayerConfig> {
  const defaults: Record<SeatIndex, PlayerConfig> = {
    3: { seat: 3, name: 'Bạn (Xanh Ngọc)', control: 'human', character: DEFAULT_SEAT_CHARACTERS[3] },
    0: { seat: 0, name: 'Máy Cam Quýt', control: 'bot', character: DEFAULT_SEAT_CHARACTERS[0] },
    1: { seat: 1, name: 'Máy Tím Hoàng Gia', control: 'bot', character: DEFAULT_SEAT_CHARACTERS[1] },
    2: { seat: 2, name: 'Máy Đỏ San Hô', control: 'bot', character: DEFAULT_SEAT_CHARACTERS[2] },
  };
  if (!overrides) return defaults;
  for (const seat of CLOCKWISE_SEATS) {
    if (overrides[seat]) {
      defaults[seat] = { ...defaults[seat], ...overrides[seat], seat };
    }
  }
  return defaults;
}

export function createInitialGameState(options?: {
  diceMode?: DiceMode;
  players?: Partial<Record<SeatIndex, Partial<PlayerConfig>>>;
  startingSeat?: SeatIndex;
}): GameState {
  const players = createInitialPlayers(options?.players);
  const horses = {} as Record<SeatIndex, Horse[]>;

  for (const seat of CLOCKWISE_SEATS) {
    horses[seat] = [0, 1, 2, 3].map((id) => ({
      id,
      seat,
      zone: 'STABLE',
      progress: -1,
    }));
  }

  const activeSeats = CLOCKWISE_SEATS.filter((s) => players[s].control !== 'off');
  const firstSeat =
    options?.startingSeat !== undefined && players[options.startingSeat].control !== 'off'
      ? options.startingSeat
      : activeSeats[0] ?? 3;

  return {
    diceMode: options?.diceMode ?? 'two',
    players,
    horses,
    currentSeat: firstSeat,
    phase: 'ROLL',
    lastDice: options?.diceMode === 'one' ? [6] : [1, 6],
    remainingDice: [],
    grantedBonusRoll: false,
    consecutiveBonusRolls: 0,
    winner: null,
    logs: [
      {
        id: 1,
        seat: firstSeat,
        message: `${players[firstSeat].name} mở màn ván cờ!`,
        type: 'roll',
      },
    ],
    nextLogId: 2,
    stats: {
      turns: 1,
      kicksBySeat: { 0: 0, 1: 0, 2: 0, 3: 0 },
    },
  };
}

export function getActiveSeats(players: Record<SeatIndex, PlayerConfig>): SeatIndex[] {
  return CLOCKWISE_SEATS.filter((seat) => players[seat].control !== 'off');
}

export function getNextActiveSeat(
  players: Record<SeatIndex, PlayerConfig>,
  currentSeat: SeatIndex
): SeatIndex {
  const idx = CLOCKWISE_SEATS.indexOf(currentSeat);
  for (let offset = 1; offset <= 4; offset++) {
    const candidate = CLOCKWISE_SEATS[(idx + offset) % 4];
    if (players[candidate].control !== 'off') {
      return candidate;
    }
  }
  return currentSeat;
}

export function isHorseFinished(state: GameState, seat: SeatIndex): boolean {
  const slots = state.horses[seat]
    .filter((h) => h.zone === 'FINISH')
    .map((h) => h.progress)
    .sort((a, b) => a - b);
  if (slots.length !== 4) return false;
  return (
    slots[0] === 3 &&
    slots[1] === 4 &&
    slots[2] === 5 &&
    slots[3] === 6
  );
}

export function findHorseAtGlobalTrack(
  state: GameState,
  globalTrackIndex: number
): Horse | null {
  for (const seat of CLOCKWISE_SEATS) {
    if (state.players[seat].control === 'off') continue;
    for (const horse of state.horses[seat]) {
      if (horse.zone === 'TRACK') {
        if (getGlobalTrackIndex(horse.seat, horse.progress) === globalTrackIndex) {
          return horse;
        }
      }
    }
  }
  return null;
}

export function findOwnHorseAtFinish(
  state: GameState,
  seat: SeatIndex,
  slot: number
): Horse | null {
  return (
    state.horses[seat].find((h) => h.zone === 'FINISH' && h.progress === slot) ??
    null
  );
}

export function doesRollGrantBonus(dice: number[], diceMode: DiceMode): boolean {
  if (diceMode === 'one') {
    return dice[0] === 6 || dice[0] === 1;
  }
  if (dice.length !== 2) return false;
  const [d1, d2] = dice;
  const isDouble = d1 === d2;
  const isOneSix = (d1 === 1 && d2 === 6) || (d1 === 6 && d2 === 1);
  return isDouble || isOneSix;
}

function canDeployWithSingleDie(
  dieVal: number,
  remainingDice: number[],
  diceMode: DiceMode
): boolean {
  if (dieVal === 1 || dieVal === 6) return true;
  if (diceMode === 'two' && remainingDice.length === 2 && remainingDice[0] === remainingDice[1]) {
    return true;
  }
  return false;
}

function evaluateMoveForSteps(
  state: GameState,
  horse: Horse,
  steps: number,
  dieIndices: number[],
  canDeploy: boolean
): MoveOption | null {
  const seat = horse.seat;

  // 1. Deploy from stable -> progress 0 on TRACK
  if (horse.zone === 'STABLE') {
    if (!canDeploy || dieIndices.length !== 1) return null;
    const startGlobal = SEAT_THEMES[seat].startTrackIndex;
    const occupant = findHorseAtGlobalTrack(state, startGlobal);
    if (occupant && occupant.seat === seat) return null;

    return {
      horseId: horse.id,
      seat,
      kind: 'DEPLOY',
      dieIndices,
      steps: 0,
      fromZone: 'STABLE',
      fromProgress: -1,
      toZone: 'TRACK',
      toProgress: 0,
      kicks: occupant ? { seat: occupant.seat, horseId: occupant.id } : null,
    };
  }

  // 2. Move along TRACK (progress 0..50)
  if (horse.zone === 'TRACK' && horse.progress < 51) {
    const targetProgress = horse.progress + steps;
    if (targetProgress > 51) return null; // Cannot overshoot gate (cua chuong)

    // No jumping: every intermediate square must be empty
    for (let step = 1; step < steps; step++) {
      const midGlobal = getGlobalTrackIndex(seat, horse.progress + step);
      if (findHorseAtGlobalTrack(state, midGlobal)) {
        return null;
      }
    }

    const destGlobal = getGlobalTrackIndex(seat, targetProgress);
    const occupant = findHorseAtGlobalTrack(state, destGlobal);
    if (occupant && occupant.seat === seat) return null;

    return {
      horseId: horse.id,
      seat,
      kind: 'TRACK_MOVE',
      dieIndices,
      steps,
      fromZone: 'TRACK',
      fromProgress: horse.progress,
      toZone: 'TRACK',
      toProgress: targetProgress,
      kicks: occupant ? { seat: occupant.seat, horseId: occupant.id } : null,
    };
  }

  // 3. Enter FINISH lane from gate (progress === 51)
  if (horse.zone === 'TRACK' && horse.progress === 51) {
    if (steps < 1 || steps > 6) return null;
    for (let slot = 1; slot <= steps; slot++) {
      if (findOwnHorseAtFinish(state, seat, slot)) {
        return null;
      }
    }

    return {
      horseId: horse.id,
      seat,
      kind: 'ENTER_FINISH',
      dieIndices,
      steps,
      fromZone: 'TRACK',
      fromProgress: 51,
      toZone: 'FINISH',
      toProgress: steps,
      kicks: null,
    };
  }

  // 4. Climb inside FINISH lane (slot 1..5 -> slot + 1 when exact step matches slot + 1)
  if (horse.zone === 'FINISH' && horse.progress < 6) {
    const nextSlot = horse.progress + 1;
    if (steps !== nextSlot) return null;
    if (findOwnHorseAtFinish(state, seat, nextSlot)) return null;

    return {
      horseId: horse.id,
      seat,
      kind: 'CLIMB_FINISH',
      dieIndices,
      steps,
      fromZone: 'FINISH',
      fromProgress: horse.progress,
      toZone: 'FINISH',
      toProgress: nextSlot,
      kicks: null,
    };
  }

  return null;
}

export function getLegalMoves(state: GameState): MoveOption[] {
  if (state.phase !== 'MOVE' || state.remainingDice.length === 0) {
    return [];
  }

  const seat = state.currentSeat;
  const horses = state.horses[seat];
  const moves: MoveOption[] = [];
  const seenKeys = new Set<string>();

  const addIfUnique = (opt: MoveOption | null) => {
    if (!opt) return;
    const key = `${opt.horseId}:${opt.kind}:${opt.toZone}:${opt.toProgress}:${opt.dieIndices.join(',')}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      moves.push(opt);
    }
  };

  // Single die options
  state.remainingDice.forEach((dieVal, idx) => {
    // Avoid duplicating identical dice checks if both dice have the same value
    const canDeploy = canDeployWithSingleDie(dieVal, state.remainingDice, state.diceMode);
    for (const horse of horses) {
      addIfUnique(evaluateMoveForSteps(state, horse, dieVal, [idx], canDeploy));
    }
  });

  // Combined 2-dice option (only when 2 dice remain and not deploying)
  if (state.remainingDice.length === 2) {
    const combinedSteps = state.remainingDice[0] + state.remainingDice[1];
    for (const horse of horses) {
      if (horse.zone !== 'STABLE') {
        addIfUnique(
          evaluateMoveForSteps(state, horse, combinedSteps, [0, 1], false)
        );
      }
    }
  }

  return moves;
}

export function rollDiceValues(diceMode: DiceMode, rng = Math.random): number[] {
  const rollOne = () => Math.floor(rng() * 6) + 1;
  return diceMode === 'one' ? [rollOne()] : [rollOne(), rollOne()];
}

export function applyRoll(state: GameState, diceValues: number[]): GameState {
  if (state.phase !== 'ROLL') {
    throw new Error(`Cannot roll during phase ${state.phase}`);
  }
  const expectedCount = state.diceMode === 'one' ? 1 : 2;
  if (diceValues.length !== expectedCount) {
    throw new Error(`Expected ${expectedCount} dice values, got ${diceValues.length}`);
  }
  for (const val of diceValues) {
    if (!Number.isInteger(val) || val < 1 || val > 6) {
      throw new Error(`Invalid die value: ${val}`);
    }
  }

  const rawBonus = doesRollGrantBonus(diceValues, state.diceMode);
  const grantedBonusRoll = rawBonus && state.consecutiveBonusRolls < 2;
  const seat = state.currentSeat;
  const playerName = state.players[seat].name;

  const diceLabel = diceValues.join(' & ');
  const bonusText = grantedBonusRoll ? ' (Thưởng thêm lượt!)' : '';
  const logEntry: GameLogEntry = {
    id: state.nextLogId,
    seat,
    message: `${playerName} tung được ${diceLabel}${bonusText}`,
    type: 'roll',
  };

  const nextState: GameState = {
    ...state,
    phase: 'MOVE',
    lastDice: [...diceValues],
    remainingDice: [...diceValues],
    grantedBonusRoll,
    logs: [logEntry, ...state.logs].slice(0, 24),
    nextLogId: state.nextLogId + 1,
  };

  const legalMoves = getLegalMoves(nextState);
  if (legalMoves.length === 0) {
    return {
      ...nextState,
      phase: 'NO_MOVES',
    };
  }

  return nextState;
}

export function resolveNoMoves(state: GameState): GameState {
  if (state.phase !== 'NO_MOVES') {
    return state;
  }

  const seat = state.currentSeat;
  const playerName = state.players[seat].name;

  if (state.grantedBonusRoll) {
    const logEntry: GameLogEntry = {
      id: state.nextLogId,
      seat,
      message: `${playerName} không đi được nhưng vẫn được tung thêm lượt!`,
      type: 'skip',
    };
    return {
      ...state,
      phase: 'ROLL',
      remainingDice: [],
      grantedBonusRoll: false,
      consecutiveBonusRolls: state.consecutiveBonusRolls + 1,
      logs: [logEntry, ...state.logs].slice(0, 24),
      nextLogId: state.nextLogId + 1,
    };
  }

  const nextSeat = getNextActiveSeat(state.players, seat);
  const logEntry: GameLogEntry = {
    id: state.nextLogId,
    seat,
    message: `${playerName} hết nước đi, chuyển lượt cho ${state.players[nextSeat].name}.`,
    type: 'skip',
  };

  return {
    ...state,
    currentSeat: nextSeat,
    phase: 'ROLL',
    remainingDice: [],
    grantedBonusRoll: false,
    consecutiveBonusRolls: 0,
    logs: [logEntry, ...state.logs].slice(0, 24),
    nextLogId: state.nextLogId + 1,
    stats: {
      ...state.stats,
      turns: state.stats.turns + 1,
    },
  };
}

export function applyMove(state: GameState, move: MoveOption): GameState {
  if (state.phase !== 'MOVE') {
    throw new Error(`Cannot move during phase ${state.phase}`);
  }

  const legalMoves = getLegalMoves(state);
  const matched = legalMoves.find(
    (m) =>
      m.horseId === move.horseId &&
      m.kind === move.kind &&
      m.toZone === move.toZone &&
      m.toProgress === move.toProgress &&
      m.dieIndices.length === move.dieIndices.length &&
      m.dieIndices.every((di, i) => di === move.dieIndices[i])
  );

  if (!matched) {
    throw new Error('Illegal move attempted');
  }

  const seat = state.currentSeat;
  const playerName = state.players[seat].name;

  // Clone horses safely
  const nextHorses = {} as Record<SeatIndex, Horse[]>;
  for (const s of CLOCKWISE_SEATS) {
    nextHorses[s] = state.horses[s].map((h) => ({ ...h }));
  }

  // Move active horse
  const targetHorse = nextHorses[seat].find((h) => h.id === matched.horseId)!;
  targetHorse.zone = matched.toZone;
  targetHorse.progress = matched.toProgress;

  // Handle kick if present
  const nextKicks = { ...state.stats.kicksBySeat };
  let actionLog: GameLogEntry;
  let logId = state.nextLogId;

  if (matched.kicks) {
    const victim = nextHorses[matched.kicks.seat].find(
      (h) => h.id === matched.kicks!.horseId
    )!;
    victim.zone = 'STABLE';
    victim.progress = -1;
    nextKicks[seat] = (nextKicks[seat] ?? 0) + 1;

    const victimName = state.players[matched.kicks.seat].name;
    actionLog = {
      id: logId++,
      seat,
      message: `${playerName} đá bay ngựa của ${victimName} về chuồng!`,
      type: 'kick',
    };
  } else if (matched.kind === 'DEPLOY') {
    actionLog = {
      id: logId++,
      seat,
      message: `${playerName} xuất chuồng 1 chiến mã.`,
      type: 'deploy',
    };
  } else if (matched.kind === 'ENTER_FINISH' || matched.kind === 'CLIMB_FINISH') {
    actionLog = {
      id: logId++,
      seat,
      message: `${playerName} đưa ngựa lên chuồng ô số ${matched.toProgress}!`,
      type: 'finish',
    };
  } else {
    actionLog = {
      id: logId++,
      seat,
      message: `${playerName} tiến ${matched.steps} bước${
        matched.toProgress === 51 ? ' (tới cửa chuồng!)' : '.'
      }`,
      type: 'move',
    };
  }

  // Remove spent dice
  const usedSet = new Set(matched.dieIndices);
  const nextRemainingDice = state.remainingDice.filter((_, idx) => !usedSet.has(idx));

  let nextState: GameState = {
    ...state,
    horses: nextHorses,
    remainingDice: nextRemainingDice,
    logs: [actionLog, ...state.logs].slice(0, 24),
    nextLogId: logId,
    stats: {
      ...state.stats,
      kicksBySeat: nextKicks,
    },
  };

  // Check victory
  if (isHorseFinished(nextState, seat)) {
    const winLog: GameLogEntry = {
      id: nextState.nextLogId,
      seat,
      message: `${playerName} đã đưa cả 4 ngựa về đích và giành chiến thắng!`,
      type: 'win',
    };
    return {
      ...nextState,
      phase: 'GAME_OVER',
      remainingDice: [],
      winner: seat,
      logs: [winLog, ...nextState.logs].slice(0, 24),
      nextLogId: nextState.nextLogId + 1,
    };
  }

  // Check if any remaining die can still be played
  if (nextRemainingDice.length > 0) {
    const followUpMoves = getLegalMoves(nextState);
    if (followUpMoves.length > 0) {
      return nextState;
    }
  }

  // Turn step finished -> either bonus roll or next player
  if (state.grantedBonusRoll) {
    return {
      ...nextState,
      phase: 'ROLL',
      remainingDice: [],
      grantedBonusRoll: false,
      consecutiveBonusRolls: state.consecutiveBonusRolls + 1,
    };
  }

  const nextSeat = getNextActiveSeat(state.players, seat);
  return {
    ...nextState,
    currentSeat: nextSeat,
    phase: 'ROLL',
    remainingDice: [],
    grantedBonusRoll: false,
    consecutiveBonusRolls: 0,
    stats: {
      ...nextState.stats,
      turns: nextState.stats.turns + 1,
    },
  };
}

export function chooseBotMove(state: GameState): MoveOption | null {
  const moves = getLegalMoves(state);
  if (moves.length === 0) return null;

  let best = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    let score = 0;

    if (move.kicks) {
      const victimHorse = state.horses[move.kicks.seat].find(
        (h) => h.id === move.kicks!.horseId
      );
      score += 500 + (victimHorse?.progress ?? 0) * 6;
    }

    if (move.kind === 'ENTER_FINISH') {
      score += 360 + move.toProgress * 25;
    } else if (move.kind === 'CLIMB_FINISH') {
      score += 320 + move.toProgress * 22;
    } else if (move.kind === 'DEPLOY') {
      score += 240;
    } else if (move.kind === 'TRACK_MOVE') {
      score += 80 + move.toProgress * 2.5 + move.steps * 2;
      if (move.toProgress === 51) {
        score += 180; // Reaching gate is strong!
      }
    }

    // Slight preference to leave single die for another move if score is close
    if (move.dieIndices.length === 1 && state.remainingDice.length === 2) {
      score += 5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }

  return best;
}
