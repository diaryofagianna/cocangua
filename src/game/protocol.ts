import type { SeatIndex } from './boardGeometry.ts';
import type { CharacterId } from './characters.ts';
import type { DiceMode, GameState, MoveOption, SeatControl } from './rules.ts';

export interface RoomSeatInfo {
  seat: SeatIndex;
  control: SeatControl;
  name: string;
  character?: CharacterId;
  occupantClientId: string | null;
  connected: boolean;
}

export interface ChatMessage {
  id: string;
  seat: SeatIndex | null;
  sender: string;
  text: string;
  timestamp: number;
}

export interface RoomSnapshot {
  roomCode: string;
  hostClientId: string;
  status: 'LOBBY' | 'PLAYING';
  diceMode: DiceMode;
  seats: Record<SeatIndex, RoomSeatInfo>;
  gameState: GameState | null;
  chat: ChatMessage[];
  /** True only for the authenticated creator viewing this room. */
  canCloseRoom?: boolean;
}

export type ClientToServerMessage =
  | {
      type: 'room:create';
      playerName: string;
      diceMode: DiceMode;
      clientId: string;
      seatCharacters?: Record<SeatIndex, CharacterId>;
    }
  | { type: 'room:join'; roomCode: string; playerName: string; clientId: string; resumeToken?: string }
  | { type: 'auth:ticket'; ticket: string }
  | { type: 'room:leave' }
  | { type: 'room:claim_seat'; targetSeat: SeatIndex }
  | { type: 'room:configure_seat'; seat: SeatIndex; control: SeatControl }
  | { type: 'room:set_seat_character'; seat: SeatIndex; character: CharacterId }
  | { type: 'room:set_dice_mode'; diceMode: DiceMode }
  | { type: 'room:start' }
  | { type: 'game:roll' }
  | { type: 'game:move'; move: MoveOption }
  | { type: 'game:restart'; backToLobby?: boolean }
  | { type: 'chat:send'; text: string };

export type ServerToClientMessage =
  | { type: 'room:joined'; roomCode: string; clientId: string; mySeat: SeatIndex | null; resumeToken?: string; room: RoomSnapshot }
  | { type: 'room:state'; room: RoomSnapshot; event?: 'rolled' | 'moved' | 'kicked' | 'won' | 'chat' }
  | { type: 'room:error'; message: string }
  | { type: 'room:resume_token'; roomCode: string; clientId: string; resumeToken: string };
