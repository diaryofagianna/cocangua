import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Copy,
  Dices,
  History,
  MessageSquare,
  Pause,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from './game/boardGeometry.ts';
import {
  readStoredCharacters,
  writeStoredCharacters,
  type CharacterId,
} from './game/characters.ts';
import type { User } from 'firebase/auth';
import {
  appendLocalMatchHistory,
  readLocalMatchHistory,
  readPlayerProfile,
  recordMatchOutcome,
  writePlayerProfile,
  type LocalMatchRecord,
  type MatchMode,
  type PlayerProfile,
} from './game/playerProfile.ts';
import { signInWithGoogle, signOutUser, subscribeAuthState } from './firebase.ts';
import {
  recordCloudMatchResult,
  saveCloudProfilePreferences,
  syncUserProfileOnLogin,
} from './services/recordsService.ts';
import {
  applyMove,
  applyRoll,
  chooseBotMove,
  createInitialGameState,
  getLegalMoves,
  resolveNoMoves,
  rollDiceValues,
  type BotDifficulty,
  type DiceMode,
  type GameState,
  type MoveOption,
  type PlayerConfig,
} from './game/rules.ts';
import type {
  ClientToServerMessage,
  RoomSnapshot,
  ServerToClientMessage,
} from './game/protocol.ts';
import { ThreeBoardCanvas, type SceneMode } from './scene/ThreeBoardCanvas.tsx';
import {
  COLD_START_BUDGET_MS,
  WAKING_NOTICE_DELAY_MS,
  WS_CONNECT_TIMEOUT_MS,
  WS_ENTRY_REPLY_TIMEOUT_MS,
  createCreateRoomRequestId,
  getHttpAttemptTimeoutMs,
  getRetryBackoffMs,
  isRetryableRoomEntryFailure,
} from './game/onlineConnect.ts';
import {
  extractRoomCode,
  ScreenOverlays,
  type PreGameScreen,
} from './components/ScreenOverlays.tsx';
import { HorsePiece } from './components/HorsePiece.tsx';
import { DieFace } from './components/DiceTray.tsx';
import { RulesModal } from './components/RulesModal.tsx';
import { RecordsModal, type RecordsTab } from './components/RecordsModal.tsx';
import { PauseModal, VictoryModal } from './components/GameModals.tsx';
import { LanguageSwitcher } from './components/LanguageSwitcher.tsx';
import { BootArtBackdrop, BootScreen } from './components/BootScreen.tsx';
import { soundFx } from './utils/sound.ts';
import {
  I18N,
  LANG_OPTIONS,
  createLocalizedPlayers,
  formatGameLog,
  readStoredLang,
  writeStoredLang,
  type Lang,
} from './i18n.ts';

type AppScreen = 'PREGAME' | 'PLAYING' | 'PAUSED';

const ACTIVE_ROOM_KEY = 'co_ca_ngua_active_room';
const ROOM_RESUME_TOKEN_KEY = 'co_ca_ngua_room_resume_token';
const ROOM_CREDS_STORAGE_KEY = 'co_ca_ngua_room_creds_v1';
const STANDALONE_CLIENT_ID_KEY = 'co_ca_ngua_standalone_client_id';
const TAB_PING_PREFIX = 'co_ca_ngua_tab_ping_';
const ROOM_CREDS_TTL_MS = 6 * 60 * 60 * 1000;
const TAB_INSTANCE_ID = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

interface StoredRoomCreds {
  clientId: string;
  resumeToken?: string;
  updatedAt: number;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function getConfiguredSocketUrl(): string {
  return (import.meta.env.VITE_WS_URL as string | undefined)?.trim() || '';
}
function getSameOriginSocketUrl(): string {
  if (typeof window !== 'undefined' && import.meta.env.BASE_URL === '/') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }
  return '';
}
function getConfiguredApiBaseUrl(): string {
  const configured = getConfiguredSocketUrl();
  if (!configured) return '';
  try {
    const url = new URL(configured);
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    return url.origin;
  } catch {
    return '';
  }
}
const CONFIGURED_API_BASE_URL = getConfiguredApiBaseUrl();
const ONLINE_ENABLED =
  Boolean(getConfiguredSocketUrl()) || import.meta.env.BASE_URL === '/';

const fallbackMemoryStorage = new Map<string, string>();

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return fallbackMemoryStorage.get(key) ?? null;
  }
}

function safeSessionSet(key: string, value: string): void {
  fallbackMemoryStorage.set(key, value);
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore strict iframe storage errors
  }
}

function safeSessionRemove(key: string): void {
  fallbackMemoryStorage.delete(key);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore strict iframe storage errors
  }
}

function safeLocalGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore private/quota storage errors
  }
}

function safeLocalRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore private/quota storage errors
  }
}

function readAllRoomCredentials(): Record<string, StoredRoomCreds> {
  const raw = safeLocalGet(ROOM_CREDS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, StoredRoomCreds>;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const valid: Record<string, StoredRoomCreds> = {};
    for (const [code, item] of Object.entries(parsed)) {
      if (
        item &&
        typeof item.clientId === 'string' &&
        typeof item.updatedAt === 'number' &&
        now - item.updatedAt < ROOM_CREDS_TTL_MS
      ) {
        valid[code] = item;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function writeRoomCredentials(roomCode: string, cid: string, resumeToken?: string): void {
  const code = roomCode.trim().toUpperCase();
  if (!code) return;
  const all = readAllRoomCredentials();
  all[code] = { clientId: cid, resumeToken, updatedAt: Date.now() };
  const entries = Object.entries(all)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, 8);
  safeLocalSet(ROOM_CREDS_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
}

function readRoomCredentials(roomCode: string): StoredRoomCreds | null {
  const code = roomCode.trim().toUpperCase();
  if (!code) return null;
  const all = readAllRoomCredentials();
  return all[code] ?? null;
}

function removeRoomCredentials(roomCode: string): void {
  const code = roomCode.trim().toUpperCase();
  if (!code) return;
  const all = readAllRoomCredentials();
  if (all[code]) {
    delete all[code];
    safeLocalSet(ROOM_CREDS_STORAGE_KEY, JSON.stringify(all));
  }
}

function getMostRecentResumableRoomCode(): string | null {
  const all = readAllRoomCredentials();
  const entries = Object.entries(all).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  for (const [code, creds] of entries) {
    if (creds.resumeToken && (isStandaloneMode() || !isRoomLiveInOtherTab(code))) {
      return code;
    }
  }
  return null;
}

function isRoomLiveInOtherTab(roomCode: string): boolean {
  const raw = safeLocalGet(`${TAB_PING_PREFIX}${roomCode.trim().toUpperCase()}`);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { tabId?: string; ts?: number };
    return (
      Boolean(parsed.tabId) &&
      parsed.tabId !== TAB_INSTANCE_ID &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < 12000
    );
  } catch {
    return false;
  }
}

function writeRoomTabPing(roomCode: string): void {
  const code = roomCode.trim().toUpperCase();
  if (!code) return;
  safeLocalSet(
    `${TAB_PING_PREFIX}${code}`,
    JSON.stringify({ tabId: TAB_INSTANCE_ID, ts: Date.now() })
  );
}

function clearRoomTabPing(roomCode: string): void {
  const code = roomCode.trim().toUpperCase();
  if (!code) return;
  const key = `${TAB_PING_PREFIX}${code}`;
  const raw = safeLocalGet(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as { tabId?: string };
    if (parsed.tabId === TAB_INSTANCE_ID) {
      safeLocalRemove(key);
    }
  } catch {
    safeLocalRemove(key);
  }
}

function createFreshClientId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateClientId(): string {
  const key = 'co_ca_ngua_client_id';
  const existing = safeSessionGet(key);
  if (existing) return existing;
  if (isStandaloneMode()) {
    const standaloneExisting = safeLocalGet(STANDALONE_CLIENT_ID_KEY);
    if (standaloneExisting) {
      safeSessionSet(key, standaloneExisting);
      return standaloneExisting;
    }
  }
  const fresh = createFreshClientId();
  safeSessionSet(key, fresh);
  if (isStandaloneMode()) {
    safeLocalSet(STANDALONE_CLIENT_ID_KEY, fresh);
  }
  return fresh;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => readStoredLang());
  const t = I18N[lang];

  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() =>
    readPlayerProfile()
  );

  const [screen, setScreen] = useState<AppScreen>('PREGAME');
  const [preGameScreen, setPreGameScreen] = useState<PreGameScreen>('HOME');

  const [seatCharacters, setSeatCharacters] = useState<Record<SeatIndex, CharacterId>>(() =>
    readStoredCharacters()
  );
  const [localPlayers, setLocalPlayers] = useState<Record<SeatIndex, PlayerConfig>>(() => {
    const prof = readPlayerProfile();
    return createLocalizedPlayers(
      readStoredLang(),
      readStoredCharacters(),
      prof.displayName,
      prof.botDifficulty
    );
  });
  const [localDiceMode, setLocalDiceMode] = useState<DiceMode>('two');

  // Local game state
  const [localGameState, setLocalGameState] = useState<GameState>(() => {
    const prof = readPlayerProfile();
    return createInitialGameState({
      diceMode: 'two',
      players: createLocalizedPlayers(
        readStoredLang(),
        readStoredCharacters(),
        prof.displayName,
        prof.botDifficulty
      ),
    });
  });

  // Online multiplayer state
  const [clientId, setClientId] = useState<string>(() =>
    typeof window !== 'undefined' ? getOrCreateClientId() : 'server'
  );
  const [playerName, setPlayerName] = useState(
    () => readPlayerProfile().displayName || I18N[readStoredLang()].defaultOnlinePlayer
  );
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [mySeat, setMySeat] = useState<SeatIndex | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [wsConnecting, setWsConnecting] = useState(false);
  const [serverWaking, setServerWaking] = useState(false);
  const [wsReconnecting, setWsReconnecting] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const [copiedRoomLink, setCopiedRoomLink] = useState(false);
  const [resumableRoomCode, setResumableRoomCode] = useState<string | null>(() =>
    typeof window !== 'undefined' && ONLINE_ENABLED ? getMostRecentResumableRoomCode() : null
  );

  // 3D & HUD UI states
  const [rollingAnim, setRollingAnim] = useState(false);
  const [rollSignal, setRollSignal] = useState(0);
  const [cameraResetSignal, setCameraResetSignal] = useState(0);
  const [selectedHorse, setSelectedHorse] = useState<{
    seat: SeatIndex;
    horseId: number;
  } | null>(null);
  const [selectedDieFilter, setSelectedDieFilter] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [muted, setMuted] = useState(() => soundFx.muted);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [recordsTab, setRecordsTab] = useState<RecordsTab>('PROFILE');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [localHistory, setLocalHistory] = useState<LocalMatchRecord[]>(() =>
    readLocalMatchHistory()
  );
  const [localMatchMode, setLocalMatchMode] = useState<'ai' | 'local'>('ai');
  const [sceneReady, setSceneReady] = useState(false);
  const [bootLeaving, setBootLeaving] = useState(false);
  const [showBootScreen, setShowBootScreen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return false;
    const roomParam = extractRoomCode(params.get('room') ?? '');
    if (roomParam && ONLINE_ENABLED) return false;
    return true;
  });

  const [sameOriginHealthy, setSameOriginHealthy] = useState<boolean | null>(() => {
    if (typeof window === 'undefined' || import.meta.env.BASE_URL !== '/') return false;
    if (import.meta.env.DEV) return true;
    return getConfiguredSocketUrl() ? null : true;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const pendingActionRef = useRef<ClientToServerMessage | null>(null);
  const intentionalLeaveRef = useRef(false);
  const activeRoomCodeRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const wsConnectTimerRef = useRef<number | null>(null);
  const wakingTimerRef = useRef<number | null>(null);
  const httpEntryAbortRef = useRef<AbortController | null>(null);
  const httpRetryTimerRef = useRef<number | null>(null);
  const wsAttemptTokenRef = useRef(0);
  const transportModeRef = useRef<'ws' | 'http'>('ws');
  const httpPollTimerRef = useRef<number | null>(null);
  const httpPollFailuresRef = useRef(0);
  const previousSnapshotRef = useRef<RoomSnapshot | null>(null);
  const sameOriginProbeRef = useRef<Promise<boolean> | null>(null);
  const sameOriginHealthyRef = useRef(sameOriginHealthy);
  sameOriginHealthyRef.current = sameOriginHealthy;
  const goatEnterTimerRef = useRef<number | null>(null);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const preGameScreenRef = useRef(preGameScreen);
  preGameScreenRef.current = preGameScreen;
  const roomRef = useRef(room);
  roomRef.current = room;
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const langRef = useRef(lang);
  langRef.current = lang;
  const clientIdRef = useRef(clientId);
  clientIdRef.current = clientId;
  const recordedWinRef = useRef<string | null>(null);
  const bootParallaxRef = useRef<HTMLDivElement | null>(null);

  const isOnline = Boolean(room && room.status === 'PLAYING');
  const activeGameState: GameState =
    isOnline && room?.gameState ? room.gameState : localGameState;
  const isHost = Boolean(room && room.hostClientId === clientId);

  const sceneMode: SceneMode = useMemo(() => {
    if (showBootScreen && !bootLeaving) {
      return 'BOOT';
    }
    if (screen !== 'PREGAME' && activeGameState.phase === 'GAME_OVER') {
      return 'VICTORY';
    }
    if (screen === 'PLAYING' || screen === 'PAUSED') {
      return 'PLAYING';
    }
    return 'SHOWCASE';
  }, [showBootScreen, bootLeaving, screen, activeGameState.phase]);

  const resetViewportScroll = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
    document.body.scrollTop = 0;
    document.body.scrollLeft = 0;
  }, []);

  // Prevent iOS Safari / standalone PWA viewport drift and bottom safe-area gaps
  useEffect(() => {
    const timers: number[] = [];
    const applyViewportHeight = () => {
      const vv = window.visualViewport;
      const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
      const vvHeight = vv?.height || layoutHeight;
      const activeEl = document.activeElement;
      const isTextInputFocused =
        activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;
      const keyboardOpen = isTextInputFocused && vvHeight < layoutHeight - 120;
      if (keyboardOpen) {
        document.documentElement.style.setProperty(
          '--app-height',
          `${Math.max(320, Math.round(vvHeight))}px`
        );
      } else {
        document.documentElement.style.removeProperty('--app-height');
      }
      resetViewportScroll();
    };

    const syncViewport = (withDelayedReset = false) => {
      applyViewportHeight();
      if (withDelayedReset) {
        [60, 200, 400].forEach((delay) => {
          const id = window.setTimeout(applyViewportHeight, delay);
          timers.push(id);
        });
      }
    };

    const onFocusIn = () => syncViewport(true);
    const onFocusOut = () => syncViewport(true);
    const onScrollOrResize = () => syncViewport(false);
    const onOrientationOrShow = () => syncViewport(true);

    syncViewport(false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('scroll', resetViewportScroll, { passive: true });
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('orientationchange', onOrientationOrShow);
    window.addEventListener('pageshow', onOrientationOrShow);
    window.visualViewport?.addEventListener('resize', onScrollOrResize);
    window.visualViewport?.addEventListener('scroll', resetViewportScroll);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('scroll', resetViewportScroll);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('orientationchange', onOrientationOrShow);
      window.removeEventListener('pageshow', onOrientationOrShow);
      window.visualViewport?.removeEventListener('resize', onScrollOrResize);
      window.visualViewport?.removeEventListener('scroll', resetViewportScroll);
    };
  }, [resetViewportScroll]);

  // Keep iOS / browser status bar theme-color and document backdrop matched to active scene
  useEffect(() => {
    const color = showBootScreen
      ? '#070514'
      : sceneMode === 'VICTORY'
        ? '#090B1A'
        : '#AA6048';
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', color);
    }
  }, [showBootScreen, sceneMode]);

  useEffect(() => {
    resetViewportScroll();
    const id = window.setTimeout(resetViewportScroll, 80);
    return () => window.clearTimeout(id);
  }, [screen, preGameScreen, chatOpen, rulesOpen, recordsOpen, resetViewportScroll]);

  // Unlock Web Audio API on first user gesture for mobile Safari/Chrome
  useEffect(() => {
    const unlockAudio = () => soundFx.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  // Sync document.body.dataset.state for deterministic lifecycle & verification
  useEffect(() => {
    if (screen === 'PREGAME') {
      document.body.dataset.state = 'title';
    } else if (screen === 'PAUSED') {
      document.body.dataset.state = 'paused';
    } else if (activeGameState.phase === 'GAME_OVER') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [screen, activeGameState.phase]);

  // Sync document lang & title whenever language changes
  useEffect(() => {
    const opt = LANG_OPTIONS.find((o) => o.code === lang);
    if (opt) {
      document.documentElement.lang = opt.htmlLang;
    }
    document.title = I18N[lang].docTitle;
  }, [lang]);

  // Subscribe to Firebase Auth state & sync player profile on sign-in
  const seatCharMainRef = useRef<CharacterId>(seatCharacters[3]);
  seatCharMainRef.current = seatCharacters[3];
  useEffect(() => {
    const unsubscribe = subscribeAuthState((user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) return;
      void syncUserProfileOnLogin(user, readPlayerProfile(), seatCharMainRef.current)
        .then((cloudProf) => {
          setPlayerProfile({
            displayName: cloudProf.displayName,
            botDifficulty: cloudProf.botDifficulty,
            gamesPlayed: cloudProf.gamesPlayed,
            wins: cloudProf.wins,
            kicks: cloudProf.kicks,
          });
          if (cloudProf.displayName) {
            setPlayerName(cloudProf.displayName);
          }
        })
        .catch(() => {
          // Ignore transient offline sync error; local profile remains available
        });
    });
    return unsubscribe;
  }, []);

  // Record career match outcome & match history once per completed match
  useEffect(() => {
    if (screen === 'PREGAME' || activeGameState.phase !== 'GAME_OVER' || activeGameState.winner === null) {
      if (activeGameState.phase !== 'GAME_OVER') {
        recordedWinRef.current = null;
      }
      return;
    }
    const matchSig = `${room?.roomCode ?? 'local'}-${activeGameState.stats.turns}-${activeGameState.winner}`;
    if (recordedWinRef.current === matchSig) return;
    recordedWinRef.current = matchSig;

    const myActiveSeat: SeatIndex =
      isOnline && mySeat !== null
        ? mySeat
        : activeGameState.players[3].control === 'human'
          ? 3
          : CLOCKWISE_SEATS.find((s) => activeGameState.players[s].control === 'human') ?? 3;
    const myPlayer = activeGameState.players[myActiveSeat];
    if (myPlayer && myPlayer.control === 'human') {
      const won = activeGameState.winner === myActiveSeat;
      const myKicks = activeGameState.stats.kicksBySeat[myActiveSeat] ?? 0;
      const nextProf = recordMatchOutcome(won, myKicks);
      setPlayerProfile(nextProf);

      const mode: MatchMode = isOnline ? 'online' : localMatchMode;
      const participantNames = CLOCKWISE_SEATS.filter(
        (s) => activeGameState.players[s].control !== 'off'
      ).map((s) => activeGameState.players[s].name);
      const winnerName = activeGameState.players[activeGameState.winner].name;
      const roomCode = isOnline && room ? room.roomCode : '';

      const entry = {
        mode,
        diceMode: activeGameState.diceMode,
        roomCode,
        winnerSeat: activeGameState.winner,
        winnerName,
        playerSeat: myActiveSeat,
        playerWon: won,
        playerKicks: myKicks,
        turns: activeGameState.stats.turns,
        participantNames,
      };
      const updatedLocal = appendLocalMatchHistory(entry);
      setLocalHistory(updatedLocal);

      if (firebaseUser && !isOnline) {
        void recordCloudMatchResult(firebaseUser, entry).catch(() => {
          // Keep local match history if offline or permission unavailable
        });
      }
    }
  }, [
    screen,
    activeGameState.phase,
    activeGameState.winner,
    activeGameState.stats.turns,
    activeGameState.stats.kicksBySeat,
    activeGameState.players,
    activeGameState.diceMode,
    isOnline,
    mySeat,
    room,
    localMatchMode,
    seatCharacters,
  ]);

  // Play a gentle turn chime when it becomes the local human's turn to roll
  const prevTurnMarkerRef = useRef<string>('');
  useEffect(() => {
    if (screen !== 'PLAYING' || activeGameState.phase !== 'ROLL') return;
    const marker = `${activeGameState.currentSeat}-${activeGameState.stats.turns}-${activeGameState.consecutiveBonusRolls}`;
    if (prevTurnMarkerRef.current === marker) return;
    const isInitialStart = prevTurnMarkerRef.current === '';
    prevTurnMarkerRef.current = marker;
    if (isInitialStart) return;

    const activePlayer = activeGameState.players[activeGameState.currentSeat];
    if (activePlayer.control === 'human' && (!isOnline || mySeat === activeGameState.currentSeat)) {
      soundFx.playTurnStart();
    }
  }, [
    screen,
    activeGameState.phase,
    activeGameState.currentSeat,
    activeGameState.stats.turns,
    activeGameState.consecutiveBonusRolls,
    activeGameState.players,
    isOnline,
    mySeat,
  ]);

  const handleChangeLang = useCallback(
    (nextLang: Lang) => {
      writeStoredLang(nextLang);
      setLang(nextLang);
      setLocalPlayers((prev) => {
        const defaults = createLocalizedPlayers(
          nextLang,
          seatCharacters,
          playerProfile.displayName,
          playerProfile.botDifficulty
        );
        const merged = { ...defaults };
        CLOCKWISE_SEATS.forEach((s) => {
          merged[s] = {
            ...defaults[s],
            control: prev[s].control,
          };
        });
        return merged;
      });
      setPlayerName((prev) => {
        const defaults = new Set(Object.values(I18N).map((item) => item.defaultOnlinePlayer));
        return defaults.has(prev) ? I18N[nextLang].defaultOnlinePlayer : prev;
      });
    },
    [seatCharacters, playerProfile.displayName, playerProfile.botDifficulty]
  );

  const handleChangePlayerName = useCallback(
    (name: string) => {
      setPlayerName(name);
      const nextProf: PlayerProfile = {
        ...playerProfile,
        displayName: name.slice(0, 24),
      };
      setPlayerProfile(nextProf);
      writePlayerProfile(nextProf);
    },
    [playerProfile]
  );

  const handleChangeBotDifficulty = useCallback(
    (diff: BotDifficulty) => {
      const nextProf: PlayerProfile = {
        ...playerProfile,
        botDifficulty: diff,
      };
      setPlayerProfile(nextProf);
      writePlayerProfile(nextProf);
      setLocalPlayers((prev) => {
        const next = { ...prev };
        CLOCKWISE_SEATS.forEach((s) => {
          next[s] = { ...next[s], botDifficulty: diff };
        });
        return next;
      });
    },
    [playerProfile]
  );

  const handleChangeSeatCharacter = useCallback(
    (seat: SeatIndex, character: CharacterId) => {
      soundFx.playSelect();
      setSeatCharacters((prev) => {
        const next = { ...prev, [seat]: character };
        writeStoredCharacters(next);
        return next;
      });
      setLocalPlayers((prev) => ({
        ...prev,
        [seat]: { ...prev[seat], character, seat },
      }));
      setLocalGameState((prev) => ({
        ...prev,
        players: {
          ...prev.players,
          [seat]: { ...prev.players[seat], character },
        },
      }));
    },
    []
  );

  const updateRoomUrlParam = useCallback((code: string | null) => {
    try {
      const url = new URL(window.location.href);
      if (code) {
        url.searchParams.set('room', code);
        safeSessionSet(ACTIVE_ROOM_KEY, code);
      } else {
        url.searchParams.delete('room');
        safeSessionRemove(ACTIVE_ROOM_KEY);
        safeSessionRemove(ROOM_RESUME_TOKEN_KEY);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
  }, []);

  const probeSameOriginBackend = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || import.meta.env.BASE_URL !== '/') {
      return false;
    }
    if (import.meta.env.DEV) {
      sameOriginHealthyRef.current = true;
      setSameOriginHealthy(true);
      return true;
    }
    if (sameOriginHealthyRef.current === true) {
      return true;
    }
    if (sameOriginProbeRef.current) {
      return sameOriginProbeRef.current;
    }
    const promise = (async () => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch('/api/health', { signal: controller.signal });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          sameOriginHealthyRef.current = false;
          sameOriginProbeRef.current = null;
          setSameOriginHealthy(false);
          return false;
        }
        const data = (await res.json()) as { ok?: boolean };
        const ok = Boolean(data?.ok);
        sameOriginHealthyRef.current = ok;
        if (!ok) {
          sameOriginProbeRef.current = null;
        }
        setSameOriginHealthy(ok);
        return ok;
      } catch {
        sameOriginProbeRef.current = null;
        return false;
      } finally {
        window.clearTimeout(timer);
      }
    })();
    sameOriginProbeRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    if (import.meta.env.BASE_URL === '/' && !import.meta.env.DEV && getConfiguredSocketUrl()) {
      void probeSameOriginBackend();
    }
  }, [probeSameOriginBackend]);

  const stopHttpPolling = useCallback(() => {
    if (httpPollTimerRef.current !== null) {
      window.clearTimeout(httpPollTimerRef.current);
      httpPollTimerRef.current = null;
    }
    httpPollFailuresRef.current = 0;
  }, []);

  const clearWsTimers = useCallback(() => {
    if (wsConnectTimerRef.current !== null) {
      window.clearTimeout(wsConnectTimerRef.current);
      wsConnectTimerRef.current = null;
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wakingTimerRef.current !== null) {
      window.clearTimeout(wakingTimerRef.current);
      wakingTimerRef.current = null;
    }
    if (httpRetryTimerRef.current !== null) {
      window.clearTimeout(httpRetryTimerRef.current);
      httpRetryTimerRef.current = null;
    }
    if (httpEntryAbortRef.current) {
      httpEntryAbortRef.current.abort();
      httpEntryAbortRef.current = null;
    }
    setServerWaking(false);
  }, []);

  const resolveApiBase = useCallback(() => {
    return sameOriginHealthyRef.current === true ? '' : CONFIGURED_API_BASE_URL;
  }, []);

  const applyJoinedRoom = useCallback(
    (payload: {
      roomCode: string;
      clientId?: string;
      room: RoomSnapshot;
      mySeat: SeatIndex | null;
      resumeToken?: string;
    }) => {
      clearWsTimers();
      setOnlineError(null);
      setWsConnecting(false);
      setWsReconnecting(false);
      reconnectAttemptRef.current = 0;
      const effectiveCid = payload.clientId || clientIdRef.current;
      if (effectiveCid !== clientIdRef.current) {
        clientIdRef.current = effectiveCid;
        setClientId(effectiveCid);
        safeSessionSet('co_ca_ngua_client_id', effectiveCid);
        if (isStandaloneMode()) {
          safeLocalSet(STANDALONE_CLIENT_ID_KEY, effectiveCid);
        }
      }
      activeRoomCodeRef.current = payload.roomCode;
      updateRoomUrlParam(payload.roomCode);
      if (payload.resumeToken) safeSessionSet(ROOM_RESUME_TOKEN_KEY, payload.resumeToken);
      else safeSessionRemove(ROOM_RESUME_TOKEN_KEY);
      writeRoomCredentials(payload.roomCode, effectiveCid, payload.resumeToken);
      writeRoomTabPing(payload.roomCode);
      setResumableRoomCode(null);
      previousSnapshotRef.current = payload.room;
      setRoom(payload.room);
      setMySeat(payload.mySeat);
      setUnreadChat(0);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (payload.room.status === 'PLAYING') {
        setScreen('PLAYING');
      } else {
        setScreen('PREGAME');
        setPreGameScreen('LOBBY');
      }
    },
    [clearWsTimers, updateRoomUrlParam]
  );

  const applyRoomSnapshotUpdate = useCallback(
    (
      nextRoom: RoomSnapshot,
      options?: {
        explicitSeat?: SeatIndex | null;
        event?: 'rolled' | 'moved' | 'kicked' | 'won' | 'chat';
        fromPoll?: boolean;
      }
    ) => {
      const prevRoom = previousSnapshotRef.current;
      previousSnapshotRef.current = nextRoom;
      setRoom(nextRoom);
      const seat =
        options?.explicitSeat !== undefined
          ? options.explicitSeat
          : CLOCKWISE_SEATS.find((s) => nextRoom.seats[s].occupantClientId === clientIdRef.current) ?? null;
      setMySeat(seat);

      if (nextRoom.status === 'PLAYING') {
        setScreen((prev) => (prev === 'PAUSED' ? 'PAUSED' : 'PLAYING'));
      } else {
        setScreen('PREGAME');
        setPreGameScreen('LOBBY');
      }

      if (options?.event === 'rolled') {
        soundFx.playDiceRoll();
        setRollSignal((n) => n + 1);
        setRollingAnim(true);
        setTimeout(() => setRollingAnim(false), 380);
      } else if (options?.event === 'kicked') {
        soundFx.playKick();
      } else if (options?.event === 'won') {
        soundFx.playVictory();
      } else if (options?.event === 'moved') {
        soundFx.playHop();
      } else if (options?.event === 'chat') {
        if (!chatOpenRef.current) {
          setUnreadChat((c) => c + 1);
          soundFx.playChatPing();
        }
      } else if (options?.fromPoll && prevRoom) {
        const lastPrevChatId = prevRoom.chat.at(-1)?.id;
        const lastNextChatId = nextRoom.chat.at(-1)?.id;
        if (lastNextChatId && lastNextChatId !== lastPrevChatId && !chatOpenRef.current) {
          setUnreadChat((c) => c + 1);
          soundFx.playChatPing();
        }
        const prevGs = prevRoom.gameState;
        const nextGs = nextRoom.gameState;
        if (prevGs && nextGs && prevGs.nextLogId !== nextGs.nextLogId) {
          const newestType = nextGs.logs[0]?.type;
          if (prevGs.phase !== 'GAME_OVER' && nextGs.phase === 'GAME_OVER') {
            soundFx.playVictory();
          } else if (
            newestType === 'roll' ||
            (prevGs.phase === 'ROLL' && nextGs.phase !== 'ROLL')
          ) {
            soundFx.playDiceRoll();
            setRollSignal((n) => n + 1);
            setRollingAnim(true);
            setTimeout(() => setRollingAnim(false), 380);
          } else if (newestType === 'kick' || CLOCKWISE_SEATS.some(
              (s) => (nextGs.stats.kicksBySeat[s] ?? 0) > (prevGs.stats.kicksBySeat[s] ?? 0)
            )) {
            soundFx.playKick();
          } else if (newestType === 'deploy' || newestType === 'move' || newestType === 'finish') {
            soundFx.playHop();
          }
        }
      }
    },
    []
  );

  const handleDeadRoomError = useCallback(
    (message: string, failedRoomCode?: string) => {
      setOnlineError(message);
      const targetCode = failedRoomCode || activeRoomCodeRef.current;
      if (
        targetCode &&
        (message.includes('Không tìm thấy phòng') ||
          message.includes('Phòng không còn tồn tại') ||
          message.includes('mã khôi phục không hợp lệ'))
      ) {
        removeRoomCredentials(targetCode);
        clearRoomTabPing(targetCode);
        setResumableRoomCode(getMostRecentResumableRoomCode());
      }
      if (
        activeRoomCodeRef.current &&
        (message.includes(activeRoomCodeRef.current) ||
          message.includes('Phòng không còn tồn tại') ||
          message.includes('Bạn chưa tham gia phòng nào'))
      ) {
        stopHttpPolling();
        clearRoomTabPing(activeRoomCodeRef.current);
        activeRoomCodeRef.current = null;
        previousSnapshotRef.current = null;
        setRoom(null);
        setMySeat(null);
        setWsReconnecting(false);
        updateRoomUrlParam(null);
      }
    },
    [stopHttpPolling, updateRoomUrlParam]
  );

  const startHttpPolling = useCallback(
    (roomCode: string) => {
      stopHttpPolling();
      transportModeRef.current = 'http';

      const scheduleNext = (delayMs: number) => {
        if (
          intentionalLeaveRef.current ||
          activeRoomCodeRef.current !== roomCode ||
          transportModeRef.current !== 'http'
        ) {
          return;
        }
        httpPollTimerRef.current = window.setTimeout(async () => {
          if (
            intentionalLeaveRef.current ||
            activeRoomCodeRef.current !== roomCode ||
            transportModeRef.current !== 'http'
          ) {
            return;
          }
          const controller = new AbortController();
          const abortTimer = window.setTimeout(() => controller.abort(), 7000);
          try {
            const base = resolveApiBase();
            const cid = clientIdRef.current;
            const res = await fetch(
              `${base}/api/rooms/${encodeURIComponent(roomCode)}/snapshot?clientId=${encodeURIComponent(cid)}`,
              {
                headers: { 'X-Room-Resume-Token': safeSessionGet(ROOM_RESUME_TOKEN_KEY) ?? '' },
                signal: controller.signal,
              }
            );
            if (res.status === 404) {
              handleDeadRoomError('Phòng không còn tồn tại.');
              return;
            }
            if (!res.ok) {
              throw new Error(`HTTP ${res.status}`);
            }
            const data = (await res.json()) as {
              type: 'room:state';
              room: RoomSnapshot;
              mySeat?: SeatIndex | null;
            };
            httpPollFailuresRef.current = 0;
            setWsReconnecting(false);
            if (activeRoomCodeRef.current === roomCode) {
              applyRoomSnapshotUpdate(data.room, {
                explicitSeat: data.mySeat ?? null,
                fromPoll: true,
              });
            }
            scheduleNext(900);
          } catch {
            httpPollFailuresRef.current += 1;
            if (httpPollFailuresRef.current >= 3 && activeRoomCodeRef.current === roomCode) {
              setWsReconnecting(true);
            }
            scheduleNext(Math.min(4000, 1200 + httpPollFailuresRef.current * 400));
          } finally {
            window.clearTimeout(abortTimer);
          }
        }, delayMs);
      };

      scheduleNext(900);
    },
    [applyRoomSnapshotUpdate, handleDeadRoomError, resolveApiBase, stopHttpPolling]
  );

  const executeHttpAction = useCallback(
    async (roomCode: string, action: ClientToServerMessage) => {
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 8000);
      try {
        const base = resolveApiBase();
        const res = await fetch(
          `${base}/api/rooms/${encodeURIComponent(roomCode)}/action`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientId: clientIdRef.current,
              resumeToken: safeSessionGet(ROOM_RESUME_TOKEN_KEY),
              action,
            }),
            signal: controller.signal,
          }
        );
        const data = (await res.json().catch(() => null)) as {
          type?: string;
          message?: string;
          room?: RoomSnapshot;
          mySeat?: SeatIndex | null;
          event?: 'rolled' | 'moved' | 'kicked' | 'won' | 'chat';
          left?: boolean;
          resumeToken?: string;
        } | null;

        if (res.status === 404) {
          handleDeadRoomError(data?.message || 'Phòng không còn tồn tại.', roomCode);
          return;
        }
        if (!res.ok) {
          setOnlineError(data?.message || I18N[langRef.current].wsConnectError);
          return;
        }
        if (data?.resumeToken && activeRoomCodeRef.current === roomCode) {
          safeSessionSet(ROOM_RESUME_TOKEN_KEY, data.resumeToken);
          writeRoomCredentials(roomCode, clientIdRef.current, data.resumeToken);
        }
        if (data?.room && !data.left && action.type !== 'room:leave') {
          setOnlineError(null);
          applyRoomSnapshotUpdate(data.room, {
            explicitSeat: data.mySeat ?? null,
            event: data.event,
            fromPoll: false,
          });
        }
      } catch {
        if (!intentionalLeaveRef.current) {
          setOnlineError(I18N[langRef.current].wsConnectError);
        }
      } finally {
        window.clearTimeout(abortTimer);
      }
    },
    [applyRoomSnapshotUpdate, handleDeadRoomError, resolveApiBase]
  );

  const resolveJoinIdentity = useCallback(
    (rawCode: string, explicitToken?: string) => {
      const code = extractRoomCode(rawCode);
      let nextCid = clientIdRef.current;
      let nextToken =
        explicitToken ??
        (safeSessionGet(ACTIVE_ROOM_KEY) === code
          ? safeSessionGet(ROOM_RESUME_TOKEN_KEY) ?? undefined
          : undefined);
      let usedSavedCreds = false;
      if (!nextToken) {
        const saved = readRoomCredentials(code);
        if (saved?.resumeToken && (isStandaloneMode() || !isRoomLiveInOtherTab(code))) {
          nextCid = saved.clientId;
          nextToken = saved.resumeToken;
          usedSavedCreds = true;
        }
      }
      return { roomCode: code, clientId: nextCid, resumeToken: nextToken, usedSavedCreds };
    },
    []
  );

  const executeHttpRoomEntry = useCallback(
    async (
      entryMsg: Extract<ClientToServerMessage, { type: 'room:create' | 'room:join' }>,
      deadlineMs = Date.now() + COLD_START_BUDGET_MS,
      attemptToken = wsAttemptTokenRef.current
    ): Promise<boolean> => {
      const hasSameOrigin = await probeSameOriginBackend();
      if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) {
        return false;
      }
      const base = hasSameOrigin ? '' : CONFIGURED_API_BASE_URL;
      if (import.meta.env.BASE_URL !== '/' && !base) {
        clearWsTimers();
        setWsConnecting(false);
        setWsReconnecting(false);
        setOnlineError(
          'Chế độ chơi trực tuyến chưa được cấu hình cho bản GitHub Pages. Bạn vẫn có thể chơi với máy hoặc chơi nhiều người trên cùng thiết bị.'
        );
        return false;
      }

      const cleanCode = entryMsg.type === 'room:join' ? extractRoomCode(entryMsg.roomCode) : '';
      const endpoint =
        entryMsg.type === 'room:create'
          ? `${base}/api/rooms`
          : `${base}/api/rooms/${encodeURIComponent(cleanCode)}/join`;
      const payload =
        entryMsg.type === 'room:create'
          ? {
              playerName: entryMsg.playerName,
              diceMode: entryMsg.diceMode,
              clientId: entryMsg.clientId,
              seatCharacters: entryMsg.seatCharacters,
              requestId: entryMsg.requestId,
            }
          : {
              playerName: entryMsg.playerName,
              clientId: entryMsg.clientId,
              resumeToken: entryMsg.resumeToken ?? safeSessionGet(ROOM_RESUME_TOKEN_KEY) ?? undefined,
            };

      const waitBackoff = (delayMs: number) =>
        new Promise<boolean>((resolve) => {
          if (httpRetryTimerRef.current !== null) {
            window.clearTimeout(httpRetryTimerRef.current);
          }
          httpRetryTimerRef.current = window.setTimeout(() => {
            httpRetryTimerRef.current = null;
            resolve(
              wsAttemptTokenRef.current === attemptToken && !intentionalLeaveRef.current
            );
          }, delayMs);
        });

      for (let attempt = 0; ; attempt += 1) {
        if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) {
          return false;
        }
        const remainingMs = deadlineMs - Date.now();
        const attemptTimeoutMs = getHttpAttemptTimeoutMs(remainingMs);
        if (attemptTimeoutMs <= 0) {
          clearWsTimers();
          setWsConnecting(false);
          setWsReconnecting(false);
          if (!activeRoomCodeRef.current) {
            setOnlineError(I18N[langRef.current].wsConnectError);
          }
          return false;
        }

        if (attempt > 0) {
          setServerWaking(true);
        }

        const controller = new AbortController();
        httpEntryAbortRef.current = controller;
        const abortTimer = window.setTimeout(() => controller.abort(), attemptTimeoutMs);
        let shouldRetry = false;

        try {
          const baseHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          const headers: Record<string, string> = { ...baseHeaders };
          if (firebaseUser) {
            try {
              const idToken = await Promise.race([
                firebaseUser.getIdToken(),
                new Promise<never>((_, reject) =>
                  window.setTimeout(() => reject(new Error('Auth token timeout')), 3500)
                ),
              ]);
              if (idToken) {
                headers.Authorization = `Bearer ${idToken}`;
              }
            } catch {
              // Fall back to guest room entry when token refresh fails or times out
            }
          }
          let res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          if (res.status === 401 && headers.Authorization) {
            // Optional auth rejected (e.g. unverified email or mismatched project): retry as guest
            delete headers.Authorization;
            res = await fetch(endpoint, {
              method: 'POST',
              headers: baseHeaders,
              body: JSON.stringify(payload),
              signal: controller.signal,
            });
          }
          const data = (await res.json().catch(() => null)) as
            | {
                type: 'room:joined';
                roomCode: string;
                clientId?: string;
                mySeat: SeatIndex | null;
                resumeToken?: string;
                room: RoomSnapshot;
              }
            | {
                type: 'room:error';
                message?: string;
              }
            | null;

          if (!res.ok || !data || data.type !== 'room:joined') {
            if (res.status === 403 && entryMsg.type === 'room:join' && entryMsg.resumeToken) {
              removeRoomCredentials(cleanCode);
              setResumableRoomCode(getMostRecentResumableRoomCode());
              const freshCid = createFreshClientId();
              const retryRes = await fetch(endpoint, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  playerName: entryMsg.playerName,
                  clientId: freshCid,
                }),
                signal: controller.signal,
              });
              const retryData = (await retryRes.json().catch(() => null)) as
                | {
                    type: 'room:joined';
                    roomCode: string;
                    clientId?: string;
                    mySeat: SeatIndex | null;
                    resumeToken?: string;
                    room: RoomSnapshot;
                  }
                | null;
              if (retryRes.ok && retryData?.type === 'room:joined') {
                transportModeRef.current = 'http';
                applyJoinedRoom(retryData);
                startHttpPolling(retryData.roomCode);
                return true;
              }
            }

            const hasStructuredRoomError = Boolean(
              data &&
                data.type === 'room:error' &&
                typeof data.message === 'string' &&
                data.message.trim().length > 0
            );
            if (
              isRetryableRoomEntryFailure({
                status: res.status,
                hasStructuredRoomError,
                isNetworkOrTimeoutError: false,
              })
            ) {
              shouldRetry = true;
            } else {
              const message =
                data && 'message' in data && data.message
                  ? data.message
                  : I18N[langRef.current].wsConnectError;
              clearWsTimers();
              setWsConnecting(false);
              setWsReconnecting(false);
              handleDeadRoomError(message, cleanCode || undefined);
              return false;
            }
          } else {
            transportModeRef.current = 'http';
            applyJoinedRoom(data);
            startHttpPolling(data.roomCode);
            return true;
          }
        } catch {
          shouldRetry = true;
        } finally {
          window.clearTimeout(abortTimer);
          if (httpEntryAbortRef.current === controller) {
            httpEntryAbortRef.current = null;
          }
        }

        if (!shouldRetry || wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) {
          return false;
        }

        const backoffMs = getRetryBackoffMs(attempt);
        const remainingAfterAttempt = deadlineMs - Date.now();
        if (remainingAfterAttempt <= 1000) {
          clearWsTimers();
          setWsConnecting(false);
          setWsReconnecting(false);
          if (!activeRoomCodeRef.current) {
            setOnlineError(I18N[langRef.current].wsConnectError);
          }
          return false;
        }

        setServerWaking(true);
        const keepGoing = await waitBackoff(
          Math.min(backoffMs, Math.max(250, remainingAfterAttempt - 500))
        );
        if (!keepGoing) return false;
      }
    },
    [
      applyJoinedRoom,
      clearWsTimers,
      firebaseUser,
      handleDeadRoomError,
      probeSameOriginBackend,
      startHttpPolling,
    ]
  );

  // WebSocket + HTTP fallback helper
  const sendWs = useCallback(
    (msg: ClientToServerMessage) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && transportModeRef.current === 'ws') {
        ws.send(JSON.stringify(msg));
        return true;
      }
      if (
        activeRoomCodeRef.current &&
        msg.type !== 'room:create' &&
        msg.type !== 'room:join'
      ) {
        void executeHttpAction(activeRoomCodeRef.current, msg);
        return true;
      }
      return false;
    },
    [executeHttpAction]
  );

  const ensureWsAndSend = useCallback(
    (incomingMsg: ClientToServerMessage) => {
      let usedSavedJoinCreds = false;
      const messageToSend: ClientToServerMessage = (() => {
        if (incomingMsg.type !== 'room:join') return incomingMsg;
        const resolved = resolveJoinIdentity(incomingMsg.roomCode, incomingMsg.resumeToken);
        usedSavedJoinCreds = resolved.usedSavedCreds;
        return {
          ...incomingMsg,
          roomCode: resolved.roomCode,
          clientId: resolved.clientId,
          resumeToken: resolved.resumeToken,
        };
      })();
      setOnlineError(null);
      intentionalLeaveRef.current = false;
      clearWsTimers();
      const attemptToken = ++wsAttemptTokenRef.current;
      const isRoomEntry =
        messageToSend.type === 'room:create' || messageToSend.type === 'room:join';
      const entryDeadlineMs = Date.now() + COLD_START_BUDGET_MS;

      const armWakingNotice = () => {
        if (wakingTimerRef.current !== null) {
          window.clearTimeout(wakingTimerRef.current);
        }
        wakingTimerRef.current = window.setTimeout(() => {
          wakingTimerRef.current = null;
          if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) return;
          setServerWaking(true);
        }, WAKING_NOTICE_DELAY_MS);
      };

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && transportModeRef.current === 'ws') {
        wsRef.current.send(JSON.stringify(messageToSend));
        if (isRoomEntry) {
          setWsConnecting(true);
          armWakingNotice();
          pendingActionRef.current = messageToSend;
          wsConnectTimerRef.current = window.setTimeout(() => {
            if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) return;
            const pending = pendingActionRef.current;
            pendingActionRef.current = null;
            if (wsRef.current) {
              const stale = wsRef.current;
              wsRef.current = null;
              stale.onopen = stale.onmessage = stale.onerror = stale.onclose = null;
              stale.close();
            }
            if (pending && (pending.type === 'room:create' || pending.type === 'room:join')) {
              void executeHttpRoomEntry(pending, entryDeadlineMs, attemptToken);
            } else {
              clearWsTimers();
              setWsConnecting(false);
            }
          }, WS_ENTRY_REPLY_TIMEOUT_MS);
        }
        return;
      }

      if (
        transportModeRef.current === 'http' &&
        (messageToSend.type === 'room:create' || messageToSend.type === 'room:join')
      ) {
        stopHttpPolling();
        setWsConnecting(true);
        armWakingNotice();
        void executeHttpRoomEntry(messageToSend, entryDeadlineMs, attemptToken);
        return;
      }

      stopHttpPolling();
      setWsConnecting(true);
      if (isRoomEntry) {
        armWakingNotice();
      }
      pendingActionRef.current = messageToSend;

      if (wsRef.current) {
        const previousWs = wsRef.current;
        wsRef.current = null;
        previousWs.onopen = previousWs.onmessage = previousWs.onerror = previousWs.onclose = null;
        if (
          previousWs.readyState === WebSocket.OPEN ||
          previousWs.readyState === WebSocket.CONNECTING
        ) {
          previousWs.close();
        }
      }

      const fallbackOrError = (message: string) => {
        if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) return;
        if (wsConnectTimerRef.current !== null) {
          window.clearTimeout(wsConnectTimerRef.current);
          wsConnectTimerRef.current = null;
        }
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        const pending = pendingActionRef.current;
        pendingActionRef.current = null;
        if (pending && (pending.type === 'room:create' || pending.type === 'room:join')) {
          void executeHttpRoomEntry(pending, entryDeadlineMs, attemptToken);
          return;
        }
        clearWsTimers();
        setWsConnecting(false);
        if (!activeRoomCodeRef.current) {
          setOnlineError(message);
        }
      };

      const connectWithUrl = (socketUrl: string, fallbackUrl: string) => {
        if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) return;
        if (!socketUrl) {
          fallbackOrError(
            'Chế độ chơi trực tuyến chưa được cấu hình cho bản GitHub Pages. Bạn vẫn có thể chơi với máy hoặc chơi nhiều người trên cùng thiết bị.'
          );
          return;
        }

        let opened = false;
        let fellBack = false;
        let ws: WebSocket;
        try {
          ws = new WebSocket(socketUrl);
        } catch {
          if (fallbackUrl) {
            connectWithUrl(fallbackUrl, '');
          } else {
            fallbackOrError(I18N[langRef.current].wsConnectError);
          }
          return;
        }
        wsRef.current = ws;

        const armReplyOrConnectTimeout = (timeoutMs: number) => {
          if (wsConnectTimerRef.current !== null) {
            window.clearTimeout(wsConnectTimerRef.current);
          }
          wsConnectTimerRef.current = window.setTimeout(() => {
            if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) return;
            if (!opened && fallbackUrl && !fellBack) {
              fellBack = true;
              ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
              if (wsRef.current === ws) wsRef.current = null;
              ws.close();
              connectWithUrl(fallbackUrl, '');
              return;
            }
            ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
            if (wsRef.current === ws) wsRef.current = null;
            ws.close();
            fallbackOrError(I18N[langRef.current].wsConnectError);
          }, timeoutMs);
        };

        armReplyOrConnectTimeout(WS_CONNECT_TIMEOUT_MS);

        ws.onopen = () => {
          if (wsAttemptTokenRef.current !== attemptToken) {
            ws.close();
            return;
          }
          opened = true;
          transportModeRef.current = 'ws';
          stopHttpPolling();
          armReplyOrConnectTimeout(WS_ENTRY_REPLY_TIMEOUT_MS);
          void (async () => {
            // Auth is an optional first-frame ticket. Guest play stays available
            // when sign-in or the ticket endpoint is unavailable.
            if (firebaseUser) {
              const ticketAbort = new AbortController();
              const ticketTimer = window.setTimeout(() => ticketAbort.abort(), 3500);
              try {
                const idToken = await Promise.race([
                  firebaseUser.getIdToken(),
                  new Promise<never>((_, reject) =>
                    window.setTimeout(() => reject(new Error('Auth token timeout')), 3500)
                  ),
                ]);
                const ticketResponse = await fetch(`${resolveApiBase()}/api/ws-ticket`, {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${idToken}` },
                  signal: ticketAbort.signal,
                });
                if (ticketResponse.ok) {
                  const ticketData = (await ticketResponse.json()) as { ticket?: string };
                  if (ticketData.ticket && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: 'auth:ticket', ticket: ticketData.ticket }));
                  }
                }
              } catch {
                // Fall back to guest multiplayer; verified stats will not be credited.
              } finally {
                window.clearTimeout(ticketTimer);
              }
            }
            if (wsAttemptTokenRef.current !== attemptToken || ws.readyState !== WebSocket.OPEN) return;
            const pending = pendingActionRef.current;
            if (pending) {
              const awaitsEntryReply =
                pending.type === 'room:create' || pending.type === 'room:join';
              ws.send(JSON.stringify(pending));
              if (awaitsEntryReply) {
                armReplyOrConnectTimeout(WS_ENTRY_REPLY_TIMEOUT_MS);
              } else {
                pendingActionRef.current = null;
                clearWsTimers();
                setWsConnecting(false);
                setWsReconnecting(false);
                reconnectAttemptRef.current = 0;
              }
            } else {
              clearWsTimers();
              setWsConnecting(false);
              setWsReconnecting(false);
              reconnectAttemptRef.current = 0;
            }
          })();
        };

        ws.onmessage = (event) => {
          let msg: ServerToClientMessage;
          try {
            msg = JSON.parse(String(event.data)) as ServerToClientMessage;
          } catch {
            return;
          }

          if (msg.type === 'room:error') {
            clearWsTimers();
            pendingActionRef.current = null;
            const entryCode =
              messageToSend.type === 'room:join' ? messageToSend.roomCode : undefined;
            if (
              usedSavedJoinCreds &&
              messageToSend.type === 'room:join' &&
              msg.message.includes('mã khôi phục')
            ) {
              usedSavedJoinCreds = false;
              removeRoomCredentials(messageToSend.roomCode);
              const freshCid = createFreshClientId();
              const retryMsg: ClientToServerMessage = {
                type: 'room:join',
                roomCode: messageToSend.roomCode,
                playerName: messageToSend.playerName,
                clientId: freshCid,
              };
              pendingActionRef.current = retryMsg;
              armReplyOrConnectTimeout(WS_ENTRY_REPLY_TIMEOUT_MS);
              ws.send(JSON.stringify(retryMsg));
              return;
            }
            setWsConnecting(false);
            handleDeadRoomError(msg.message, entryCode);
            return;
          }

          if (msg.type === 'room:resume_token') {
            const currentRoomCode = activeRoomCodeRef.current;
            if (
              currentRoomCode &&
              msg.roomCode === currentRoomCode &&
              msg.clientId === clientIdRef.current
            ) {
              safeSessionSet(ROOM_RESUME_TOKEN_KEY, msg.resumeToken);
              writeRoomCredentials(currentRoomCode, clientIdRef.current, msg.resumeToken);
            }
            return;
          }

          if (msg.type === 'room:joined') {
            pendingActionRef.current = null;
            transportModeRef.current = 'ws';
            stopHttpPolling();
            applyJoinedRoom(msg);
            return;
          }

          if (msg.type === 'room:state') {
            applyRoomSnapshotUpdate(msg.room, {
              event: msg.event,
              fromPoll: false,
            });
          }
        };

        ws.onerror = () => {
          if (wsAttemptTokenRef.current !== attemptToken) return;
          if (!opened && fallbackUrl && !fellBack) {
            return;
          }
          if (!opened) {
            ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
            if (wsRef.current === ws) wsRef.current = null;
            ws.close();
            fallbackOrError(I18N[langRef.current].wsConnectError);
          }
        };

        ws.onclose = () => {
          if (wsRef.current === ws) {
            wsRef.current = null;
          }
          if (wsAttemptTokenRef.current !== attemptToken) return;
          if (!opened && fallbackUrl && !fellBack && !intentionalLeaveRef.current) {
            fellBack = true;
            connectWithUrl(fallbackUrl, '');
            return;
          }
          const pendingEntry = pendingActionRef.current;
          if (
            !opened ||
            (pendingEntry &&
              (pendingEntry.type === 'room:create' || pendingEntry.type === 'room:join'))
          ) {
            fallbackOrError(I18N[langRef.current].wsConnectError);
            return;
          }
          clearWsTimers();
          setWsConnecting(false);
          const roomToRecover = activeRoomCodeRef.current;
          if (roomToRecover && !intentionalLeaveRef.current && transportModeRef.current === 'ws') {
            setWsReconnecting(true);
            const delay = Math.min(8000, 1000 * Math.pow(1.6, reconnectAttemptRef.current));
            reconnectAttemptRef.current += 1;
            reconnectTimerRef.current = window.setTimeout(() => {
              ensureWsAndSend({
                type: 'room:join',
                roomCode: roomToRecover,
                playerName: playerNameRef.current || I18N[langRef.current].defaultOnlinePlayer,
                clientId: clientIdRef.current,
                resumeToken: safeSessionGet(ROOM_RESUME_TOKEN_KEY) ?? undefined,
              });
            }, delay);
          }
        };
      };

      void (async () => {
        const hasSameOrigin = await probeSameOriginBackend();
        if (wsAttemptTokenRef.current !== attemptToken || intentionalLeaveRef.current) return;
        const sameOriginUrl = getSameOriginSocketUrl();
        const configuredUrl = getConfiguredSocketUrl();
        const primaryUrl = hasSameOrigin ? sameOriginUrl : configuredUrl || sameOriginUrl;
        const fallbackUrl =
          !hasSameOrigin && configuredUrl && sameOriginUrl && configuredUrl !== sameOriginUrl
            ? sameOriginUrl
            : '';
        connectWithUrl(primaryUrl, fallbackUrl);
      })();
    },
    [
      applyJoinedRoom,
      applyRoomSnapshotUpdate,
      clearWsTimers,
      firebaseUser,
      executeHttpRoomEntry,
      handleDeadRoomError,
      probeSameOriginBackend,
      resolveJoinIdentity,
      resolveApiBase,
      stopHttpPolling,
    ]
  );

  // Keep active-tab lock alive and automatically resync/reconnect when a saved phone app returns to foreground
  useEffect(() => {
    const activeCode = room?.roomCode;
    if (!activeCode) return;

    writeRoomTabPing(activeCode);
    const pingId = window.setInterval(() => {
      writeRoomTabPing(activeCode);
    }, 4000);

    const syncOnResume = () => {
      if (document.visibilityState === 'hidden' || intentionalLeaveRef.current) return;
      const code = activeRoomCodeRef.current;
      if (!code) return;
      writeRoomTabPing(code);
      if (
        transportModeRef.current === 'ws' &&
        (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN)
      ) {
        ensureWsAndSend({
          type: 'room:join',
          roomCode: code,
          playerName: playerNameRef.current || I18N[langRef.current].defaultOnlinePlayer,
          clientId: clientIdRef.current,
          resumeToken: safeSessionGet(ROOM_RESUME_TOKEN_KEY) ?? undefined,
        });
        return;
      }
      const base = resolveApiBase();
      fetch(
        `${base}/api/rooms/${encodeURIComponent(code)}/snapshot?clientId=${encodeURIComponent(clientIdRef.current)}`,
        {
          headers: { 'X-Room-Resume-Token': safeSessionGet(ROOM_RESUME_TOKEN_KEY) ?? '' },
        }
      )
        .then(async (res) => {
          if (res.status === 404) {
            handleDeadRoomError('Phòng không còn tồn tại.', code);
            return;
          }
          if (!res.ok) return;
          const data = (await res.json()) as {
            type: 'room:state';
            room: RoomSnapshot;
            mySeat?: SeatIndex | null;
          };
          if (activeRoomCodeRef.current === code && data?.room) {
            applyRoomSnapshotUpdate(data.room, {
              explicitSeat: data.mySeat ?? null,
              fromPoll: true,
            });
          }
        })
        .catch(() => {});
    };

    const onPageHide = () => clearRoomTabPing(activeCode);

    document.addEventListener('visibilitychange', syncOnResume);
    window.addEventListener('pageshow', syncOnResume);
    window.addEventListener('online', syncOnResume);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(pingId);
      document.removeEventListener('visibilitychange', syncOnResume);
      window.removeEventListener('pageshow', syncOnResume);
      window.removeEventListener('online', syncOnResume);
      window.removeEventListener('pagehide', onPageHide);
      clearRoomTabPing(activeCode);
    };
  }, [
    room?.roomCode,
    applyRoomSnapshotUpdate,
    ensureWsAndSend,
    handleDeadRoomError,
    resolveApiBase,
  ]);

  // Handle ?autostart=1, ?room=CODE, and page reload / saved-app auto-rejoin on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    const storedActiveRoom = safeSessionGet(ACTIVE_ROOM_KEY);

    if (!ONLINE_ENABLED && roomParam) {
      setOnlineError('Liên kết phòng trực tuyến chỉ hoạt động khi máy chủ multiplayer được cấu hình.');
      return;
    }

    if (roomParam) {
      const cleanCode = extractRoomCode(roomParam);
      if (cleanCode) {
        setJoinCodeInput(cleanCode);
        const savedCreds = readRoomCredentials(cleanCode);
        const canAutoResume =
          (storedActiveRoom && storedActiveRoom === cleanCode) ||
          Boolean(
            savedCreds?.resumeToken &&
              (isStandaloneMode() || !isRoomLiveInOtherTab(cleanCode))
          );
        if (canAutoResume) {
          ensureWsAndSend({
            type: 'room:join',
            roomCode: cleanCode,
            playerName: playerNameRef.current || I18N[langRef.current].defaultOnlinePlayer,
            clientId: savedCreds?.clientId ?? clientIdRef.current,
            resumeToken:
              savedCreds?.resumeToken ??
              safeSessionGet(ROOM_RESUME_TOKEN_KEY) ??
              undefined,
          });
        } else {
          setPreGameScreen('ONLINE_ENTRY');
        }
        return;
      }
    }

    if (params.get('autostart') === '1') {
      const prof = readPlayerProfile();
      const fresh = createInitialGameState({
        diceMode: 'two',
        players: createLocalizedPlayers(
          readStoredLang(),
          readStoredCharacters(),
          prof.displayName,
          prof.botDifficulty
        ),
      });
      setLocalGameState(fresh);
      setScreen('PLAYING');
    }
  }, [ensureWsAndSend]);

  // Clean up WebSocket, polling & timers on unmount
  useEffect(() => {
    return () => {
      intentionalLeaveRef.current = true;
      clearWsTimers();
      stopHttpPolling();
      if (goatEnterTimerRef.current !== null) {
        window.clearTimeout(goatEnterTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [clearWsTimers, stopHttpPolling]);

  const triggerMoveFeedback = useCallback(
    (kind: MoveOption['kind'], kicked: boolean, won: boolean) => {
      if (won) {
        soundFx.playVictory();
      } else if (kicked) {
        soundFx.playKick();
      } else if (kind === 'DEPLOY') {
        soundFx.playDeploy();
      } else if (kind === 'ENTER_FINISH' || kind === 'CLIMB_FINISH') {
        soundFx.playFinishSlot();
      } else {
        soundFx.playHop();
      }
    },
    []
  );

  // Local AI & NO_MOVES automation loop
  useEffect(() => {
    if (screen !== 'PLAYING' || isOnline) return;
    const gs = localGameState;
    if (gs.phase === 'GAME_OVER') return;

    if (gs.phase === 'NO_MOVES') {
      soundFx.playNoMoves();
      const timer = setTimeout(() => {
        setLocalGameState((prev) => resolveNoMoves(prev));
        setSelectedHorse(null);
        setSelectedDieFilter(null);
      }, 1050);
      return () => clearTimeout(timer);
    }

    const activePlayer = gs.players[gs.currentSeat];
    if (activePlayer.control === 'bot') {
      if (gs.phase === 'ROLL') {
        const timer = setTimeout(() => {
          soundFx.playDiceRoll();
          const dice = rollDiceValues(gs.diceMode);
          setLocalGameState((prev) =>
            prev.phase === 'ROLL' ? applyRoll(prev, dice) : prev
          );
          setRollSignal((n) => n + 1);
          setRollingAnim(true);
          setTimeout(() => setRollingAnim(false), 380);
        }, 550);
        return () => clearTimeout(timer);
      }

      if (gs.phase === 'MOVE') {
        const timer = setTimeout(() => {
          const move = chooseBotMove(gs);
          if (!move) {
            setLocalGameState((prev) =>
              resolveNoMoves({ ...prev, phase: 'NO_MOVES' })
            );
            return;
          }
          setLocalGameState((prev) => {
            const next = applyMove(prev, move);
            triggerMoveFeedback(
              move.kind,
              Boolean(move.kicks),
              next.winner !== null
            );
            return next;
          });
        }, 780);
        return () => clearTimeout(timer);
      }
    }
  }, [screen, isOnline, localGameState, triggerMoveFeedback]);

  const legalMoves = useMemo(
    () => getLegalMoves(activeGameState),
    [activeGameState]
  );

  const canHumanAct = useMemo(() => {
    if (screen !== 'PLAYING') return false;
    if (activeGameState.phase === 'GAME_OVER') return false;
    const currentPlayer = activeGameState.players[activeGameState.currentSeat];
    if (currentPlayer.control !== 'human') return false;
    if (isOnline) {
      return mySeat === activeGameState.currentSeat;
    }
    return true;
  }, [screen, activeGameState, isOnline, mySeat]);

  const handleRoll = useCallback(() => {
    if (!canHumanAct || activeGameState.phase !== 'ROLL' || rollingAnim) return;
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    soundFx.playDiceRoll();

    if (isOnline) {
      sendWs({ type: 'game:roll' });
      return;
    }

    const dice = rollDiceValues(localGameState.diceMode);
    setLocalGameState((prev) =>
      prev.phase === 'ROLL' ? applyRoll(prev, dice) : prev
    );
    setRollSignal((n) => n + 1);
    setRollingAnim(true);
    setTimeout(() => setRollingAnim(false), 380);
  }, [canHumanAct, activeGameState.phase, rollingAnim, isOnline, sendWs, localGameState.diceMode]);

  const handleExecuteMove = useCallback(
    (move: MoveOption) => {
      if (!canHumanAct || activeGameState.phase !== 'MOVE') return;
      setSelectedHorse(null);
      setSelectedDieFilter(null);

      if (isOnline) {
        sendWs({ type: 'game:move', move });
        return;
      }

      setLocalGameState((prev) => {
        const next = applyMove(prev, move);
        triggerMoveFeedback(
          move.kind,
          Boolean(move.kicks),
          next.winner !== null
        );
        return next;
      });
    },
    [canHumanAct, activeGameState.phase, isOnline, sendWs, triggerMoveFeedback]
  );

  const handleSelectHorse = useCallback(
    (seat: SeatIndex, horseId: number) => {
      if (!canHumanAct || activeGameState.phase !== 'MOVE') return;
      if (seat !== activeGameState.currentSeat) return;

      const candidateMoves = legalMoves.filter((m) => {
        if (m.horseId !== horseId) return false;
        if (selectedDieFilter !== null) {
          return m.dieIndices.length === 1 && m.dieIndices[0] === selectedDieFilter;
        }
        return true;
      });

      if (candidateMoves.length === 0) return;

      const uniqueDestKeys = new Set(
        candidateMoves.map((m) => `${m.toZone}:${m.toProgress}`)
      );

      if (uniqueDestKeys.size === 1) {
        handleExecuteMove(candidateMoves[0]);
        return;
      }

      soundFx.playSelect();
      setSelectedHorse((prev) =>
        prev && prev.seat === seat && prev.horseId === horseId
          ? null
          : { seat, horseId }
      );
    },
    [
      canHumanAct,
      activeGameState.phase,
      activeGameState.currentSeat,
      legalMoves,
      selectedDieFilter,
      handleExecuteMove,
    ]
  );

  const handleStartVsAiOrQuick = useCallback(() => {
    const aiPlayers = createLocalizedPlayers(
      lang,
      seatCharacters,
      playerProfile.displayName,
      playerProfile.botDifficulty
    );
    setLocalMatchMode('ai');
    setLocalPlayers(aiPlayers);
    const fresh = createInitialGameState({
      diceMode: localDiceMode,
      players: aiPlayers,
    });
    setLocalGameState(fresh);
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setLogOpen(false);
    setScreen('PLAYING');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [localDiceMode, lang, seatCharacters, playerProfile.displayName, playerProfile.botDifficulty]);

  const handleStartLocalCustom = useCallback(() => {
    const withChars = { ...localPlayers };
    CLOCKWISE_SEATS.forEach((s) => {
      withChars[s] = {
        ...withChars[s],
        character: seatCharacters[s],
        botDifficulty: playerProfile.botDifficulty,
      };
    });
    setLocalMatchMode('local');
    const fresh = createInitialGameState({
      diceMode: localDiceMode,
      players: withChars,
    });
    setLocalGameState(fresh);
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setLogOpen(false);
    setScreen('PLAYING');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [localDiceMode, localPlayers, seatCharacters, playerProfile.botDifficulty]);

  const handleRestart = useCallback(() => {
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    if (isOnline) {
      sendWs({ type: 'game:restart', backToLobby: false });
      setScreen('PLAYING');
      return;
    }
    const withChars = { ...localPlayers };
    CLOCKWISE_SEATS.forEach((s) => {
      withChars[s] = {
        ...withChars[s],
        character: seatCharacters[s],
        botDifficulty: playerProfile.botDifficulty,
      };
    });
    const fresh = createInitialGameState({
      diceMode: localDiceMode,
      players: withChars,
    });
    setLocalGameState(fresh);
    setScreen('PLAYING');
  }, [isOnline, sendWs, localDiceMode, localPlayers, seatCharacters, playerProfile.botDifficulty]);

  const handleBackToLobby = useCallback(() => {
    if (!isOnline || !isHost) return;
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setChatOpen(false);
    setLogOpen(false);
    sendWs({ type: 'game:restart', backToLobby: true });
  }, [isOnline, isHost, sendWs]);

  const handleQuitToTitle = useCallback(() => {
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setChatOpen(false);
    setLogOpen(false);
    if (room) {
      intentionalLeaveRef.current = true;
      clearWsTimers();
      stopHttpPolling();
      setWsConnecting(false);
      setWsReconnecting(false);
      sendWs({ type: 'room:leave' });
      removeRoomCredentials(room.roomCode);
      clearRoomTabPing(room.roomCode);
      setResumableRoomCode(getMostRecentResumableRoomCode());
      activeRoomCodeRef.current = null;
      previousSnapshotRef.current = null;
      updateRoomUrlParam(null);
      setRoom(null);
      setMySeat(null);
    }
    setScreen('PREGAME');
    setPreGameScreen('HOME');
  }, [clearWsTimers, room, sendWs, stopHttpPolling, updateRoomUrlParam]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFx.muted = next;
      return next;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showBootScreen) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (isInput) return;

      if (rulesOpen) {
        if (e.key === 'Escape') setRulesOpen(false);
        return;
      }
      if (recordsOpen) {
        if (e.key === 'Escape') setRecordsOpen(false);
        return;
      }

      if (screen === 'PREGAME') {
        if (
          (e.key === 'Enter' || e.key === ' ') &&
          preGameScreen === 'HOME' &&
          !room
        ) {
          e.preventDefault();
          handleStartVsAiOrQuick();
        }
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setCameraResetSignal((n) => n + 1);
        return;
      }

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (activeGameState.phase !== 'GAME_OVER') {
          e.preventDefault();
          setScreen((prev) => (prev === 'PAUSED' ? 'PLAYING' : 'PAUSED'));
        }
        return;
      }

      if (screen === 'PLAYING' && e.key === ' ') {
        if (canHumanAct && activeGameState.phase === 'ROLL') {
          e.preventDefault();
          handleRoll();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showBootScreen,
    rulesOpen,
    recordsOpen,
    screen,
    preGameScreen,
    room,
    activeGameState.phase,
    canHumanAct,
    handleStartVsAiOrQuick,
    handleRoll,
    toggleMute,
  ]);

  const handleCopyRoomLink = () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedRoomLink(true);
    setTimeout(() => setCopiedRoomLink(false), 1800);
  };

  const handleSendChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !room) return;
    sendWs({ type: 'chat:send', text: trimmed });
    setChatInput('');
  };

  const currentTheme = SEAT_THEMES[activeGameState.currentSeat];
  const currentPlayer = activeGameState.players[activeGameState.currentSeat];

  const activeSeatCharacters: Record<SeatIndex, CharacterId> = useMemo(() => {
    if (room) {
      return {
        0: room.seats[0].character ?? seatCharacters[0],
        1: room.seats[1].character ?? seatCharacters[1],
        2: room.seats[2].character ?? seatCharacters[2],
        3: room.seats[3].character ?? seatCharacters[3],
      };
    }
    return seatCharacters;
  }, [room, seatCharacters]);

  const showTwoDice = activeGameState.diceMode === 'two';

  return (
    <div
      className={`app-shell fixed inset-0 w-full overflow-hidden select-none ${
        showBootScreen ? 'bg-[#070514]' : 'bg-[#AA6048]'
      }`}
    >
      {/* Animated Cosmic Artwork Backdrop behind transparent 3D orbit canvas during boot */}
      {showBootScreen && (
        <BootArtBackdrop
          alt={t.bootImageAlt}
          parallaxRef={bootParallaxRef}
          leaving={bootLeaving}
        />
      )}

      {/* Full-Viewport 3D Toy Tabletop & Cosmic Victory Canvas */}
      <div
        className={`absolute inset-0 ${
          showBootScreen && !bootLeaving ? 'z-10 pointer-events-none' : 'z-0'
        }`}
      >
        <ThreeBoardCanvas
          lang={lang}
          sceneMode={sceneMode}
          gameState={activeGameState}
          seatCharacters={activeSeatCharacters}
          legalMoves={legalMoves}
          canHumanAct={canHumanAct}
          selectedHorse={selectedHorse}
          selectedDieFilter={selectedDieFilter}
          rollSignal={rollSignal}
          cameraResetSignal={cameraResetSignal}
          onRollDice={handleRoll}
          onSelectHorse={handleSelectHorse}
          onExecuteMove={handleExecuteMove}
          onTapSleepyGoat={() => {
            if (
              screenRef.current !== 'PREGAME' ||
              preGameScreenRef.current !== 'HOME' ||
              roomRef.current
            ) {
              return;
            }
            if (goatEnterTimerRef.current !== null) return;
            goatEnterTimerRef.current = window.setTimeout(() => {
              goatEnterTimerRef.current = null;
              if (
                screenRef.current === 'PREGAME' &&
                preGameScreenRef.current === 'HOME' &&
                !roomRef.current
              ) {
                handleStartVsAiOrQuick();
              }
            }, 260);
          }}
          onSceneReady={() => setSceneReady(true)}
        />
      </div>

      {/* SCREENS 01, 02, 03 — Home, Game Mode, Local Setup, Online Entry, Lobby */}
      {screen === 'PREGAME' && (!showBootScreen || bootLeaving) && (
        <ScreenOverlays
          lang={lang}
          onChangeLang={handleChangeLang}
          preGameScreen={preGameScreen}
          onNavigate={(nextScreen) => {
            setOnlineError(null);
            if (nextScreen !== 'ONLINE_ENTRY' && nextScreen !== 'LOBBY') {
              wsAttemptTokenRef.current += 1;
              pendingActionRef.current = null;
              clearWsTimers();
              setWsConnecting(false);
            }
            if (nextScreen === 'HOME' && !room) {
              updateRoomUrlParam(null);
            }
            setPreGameScreen(nextScreen);
          }}
          seatCharacters={seatCharacters}
          onChangeSeatCharacter={handleChangeSeatCharacter}
          localPlayers={localPlayers}
          onUpdateLocalPlayer={(seat, patch) =>
            setLocalPlayers((prev) => ({
              ...prev,
              [seat]: { ...prev[seat], ...patch, seat },
            }))
          }
          localDiceMode={localDiceMode}
          onChangeLocalDiceMode={setLocalDiceMode}
          botDifficulty={playerProfile.botDifficulty}
          onChangeBotDifficulty={handleChangeBotDifficulty}
          playerProfile={playerProfile}
          onStartQuickPlay={handleStartVsAiOrQuick}
          onStartVsAi={handleStartVsAiOrQuick}
          onStartLocalCustom={handleStartLocalCustom}
          onOpenRules={() => setRulesOpen(true)}
          onOpenRecords={(tab = 'PROFILE') => {
            setRecordsTab(tab);
            setRecordsOpen(true);
          }}
          muted={muted}
          onToggleMute={toggleMute}
          playerName={playerName}
          onChangePlayerName={handleChangePlayerName}
          joinCodeInput={joinCodeInput}
          onChangeJoinCodeInput={setJoinCodeInput}
          room={room}
          myClientId={clientId}
          mySeat={mySeat}
          onlineError={onlineError}
          wsConnecting={wsConnecting}
          serverWaking={serverWaking}
          onlineEnabled={ONLINE_ENABLED}
          apiBaseUrl={sameOriginHealthy === true ? '' : CONFIGURED_API_BASE_URL}
          resumableRoomCode={resumableRoomCode}
          onResumeSavedRoom={(code) => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            ensureWsAndSend({
              type: 'room:join',
              roomCode: code,
              playerName: playerName || t.defaultOnlinePlayer,
              clientId,
            });
          }}
          onClearResumableRoom={(code) => {
            removeRoomCredentials(code);
            clearRoomTabPing(code);
            setResumableRoomCode(getMostRecentResumableRoomCode());
          }}
          onCreateRoom={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            ensureWsAndSend({
              type: 'room:create',
              playerName: playerName || t.defaultOnlinePlayer,
              diceMode: localDiceMode,
              clientId,
              seatCharacters,
              requestId: createCreateRoomRequestId(),
            });
          }}
          onJoinRoom={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            const parsedCode = extractRoomCode(joinCodeInput);
            if (!parsedCode) return;
            if (parsedCode !== joinCodeInput) {
              setJoinCodeInput(parsedCode);
            }
            ensureWsAndSend({
              type: 'room:join',
              roomCode: parsedCode,
              playerName: playerName || t.defaultOnlinePlayer,
              clientId,
            });
          }}
          onLeaveRoom={handleQuitToTitle}
          onClaimSeat={(targetSeat) =>
            sendWs({ type: 'room:claim_seat', targetSeat })
          }
          onConfigureRoomSeat={(seat, control) =>
            sendWs({ type: 'room:configure_seat', seat, control })
          }
          onSetRoomSeatCharacter={(seat, character) => {
            soundFx.playSelect();
            sendWs({ type: 'room:set_seat_character', seat, character });
          }}
          onSetRoomDiceMode={(diceMode) =>
            sendWs({ type: 'room:set_dice_mode', diceMode })
          }
          onStartOnline={() => sendWs({ type: 'room:start' })}
        />
      )}

      {/* SCREEN 04 — Pure 3D Tabletop HUD */}
      {screen !== 'PREGAME' && activeGameState.phase !== 'GAME_OVER' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud">
          {/* Top HUD Bar */}
          <header className="flex flex-col gap-1.5 sm:gap-2 [@media(max-height:500px)]:gap-1">
            <div className="flex items-center justify-between gap-2">
              {/* Active Turn Banner */}
              <div
                className="pointer-events-auto flex-1 sm:flex-initial flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-2xl bg-[#FAF0DC] border-2 shadow-lg min-w-0"
                style={{ borderColor: currentTheme.primary }}
              >
                <div
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border border-[#321E14]/15"
                  style={{ backgroundColor: currentTheme.light }}
                >
                  <HorsePiece
                    seat={activeGameState.currentSeat}
                    horseId={0}
                    character={currentPlayer.character ?? activeSeatCharacters[activeGameState.currentSeat]}
                    size={26}
                    lang={lang}
                  />
                </div>
                <div className="min-w-0 flex-1 sm:flex-initial">
                  <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-[#5B4435] min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: currentTheme.primary }}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap">{t.turnLabel(activeGameState.stats.turns)}</span>
                    {activeGameState.grantedBonusRoll && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FAB4B4]/55 text-[#321E14] text-[10px] font-extrabold whitespace-nowrap">
                        {t.bonusRollBadge}
                      </span>
                    )}
                  </div>
                  <div className="font-display text-xs sm:text-base font-extrabold text-[#321E14] truncate max-w-full sm:max-w-[200px]">
                    {currentPlayer.name}
                    {isOnline && mySeat === activeGameState.currentSeat ? ` ${t.youTag}` : ''}
                  </div>
                </div>

                {isOnline && room && (
                  <div className="hidden sm:flex items-center gap-1.5 pl-2.5 ml-1 border-l border-[#321E14]/20 shrink-0">
                    <span className="font-mono text-xs font-extrabold text-[#321E14] whitespace-nowrap">
                      {room.roomCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRoomLink}
                      className="h-8 px-2.5 rounded-lg bg-[#C3DCCA] border border-[#321E14]/30 text-[#321E14] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#B2D3BC] cursor-pointer whitespace-nowrap"
                    >
                      {copiedRoomLink ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          {t.copiedShort}
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          {t.inviteShort}
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop 4-Seat Compact Roster Strip */}
              <div className="hidden lg:flex items-center gap-2 pointer-events-auto">
                {CLOCKWISE_SEATS.map((seat) => {
                  const player = activeGameState.players[seat];
                  if (player.control === 'off') return null;
                  const theme = SEAT_THEMES[seat];
                  const isActive = activeGameState.currentSeat === seat;
                  const finCount = activeGameState.horses[seat].filter(
                    (h) => h.zone === 'FINISH' && h.progress >= 3
                  ).length;

                  return (
                    <div
                      key={seat}
                      className={`px-3 py-1.5 rounded-2xl border-2 flex items-center gap-2 bg-[#FAF0DC] shadow-md transition-transform ${
                        isActive ? 'scale-[1.03]' : 'opacity-85'
                      }`}
                      style={{
                        borderColor: isActive ? theme.primary : '#321E14',
                      }}
                    >
                      <HorsePiece
                        seat={seat}
                        horseId={0}
                        character={player.character ?? activeSeatCharacters[seat]}
                        size={24}
                        lang={lang}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#321E14] max-w-[96px] truncate">
                          {player.name}
                        </div>
                        <div className="text-[11px] font-semibold text-[#5B4435] flex items-center gap-1 whitespace-nowrap">
                          {isActive ? (
                            <span style={{ color: theme.dark }} className="font-extrabold">
                              {t.playingStatus}
                            </span>
                          ) : (
                            <span>{t.seatNames[seat]}</span>
                          )}
                          <span>·</span>
                          <span className="font-mono tabular-nums font-bold text-[#321E14]">
                            {finCount}/4
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right Utility Buttons (>=44px mobile touch targets) */}
              <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
                <div className="hidden md:block">
                  <LanguageSwitcher lang={lang} onChange={handleChangeLang} compact />
                </div>
                <button
                  type="button"
                  onClick={() => setLogOpen((o) => !o)}
                  aria-label={t.matchLogButton}
                  title={t.matchLogTitle}
                  className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border flex items-center justify-center shadow-md transition-colors cursor-pointer ${
                    logOpen
                      ? 'bg-[#321E14] border-[#321E14] text-[#FAF0DC]'
                      : 'bg-[#FAF0DC] border-[#321E14]/35 text-[#321E14] hover:bg-[#FAD282]'
                  }`}
                >
                  <History className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCameraResetSignal((n) => n + 1)}
                  aria-label={t.resetCameraTitle}
                  title={t.resetCameraTitle}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
                >
                  <Compass className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRulesOpen(true)}
                  aria-label={t.rulesButton}
                  title={t.rulesButton}
                  className="hidden sm:flex w-11 h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? t.muteOn : t.muteOff}
                  title={muted ? `${t.muteOn} (M)` : `${t.muteOff} (M)`}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('PAUSED')}
                  aria-label={t.pauseTitle}
                  title={t.pauseTitle}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Mobile / Tablet Compact 4-Seat Strip */}
            <div className="grid grid-cols-4 lg:hidden gap-1 pointer-events-auto">
              {CLOCKWISE_SEATS.map((seat) => {
                const player = activeGameState.players[seat];
                const theme = SEAT_THEMES[seat];
                if (player.control === 'off') {
                  return (
                    <div
                      key={seat}
                      className="px-1.5 py-1 [@media(max-height:500px)]:py-0.5 rounded-xl border border-[#321E14]/25 bg-[#FAF0DC]/70 text-[10px] font-semibold text-[#5B4435] text-center truncate opacity-60"
                    >
                      {t.closedSeat}
                    </div>
                  );
                }
                const isActive = activeGameState.currentSeat === seat;
                const finCount = activeGameState.horses[seat].filter(
                  (h) => h.zone === 'FINISH' && h.progress >= 3
                ).length;

                return (
                  <div
                    key={seat}
                    className={`px-1.5 py-1 [@media(max-height:500px)]:py-0.5 rounded-xl border-2 bg-[#FAF0DC] flex items-center justify-center gap-1 shadow-sm min-w-0 ${
                      isActive ? 'ring-1 ring-[#321E14]/20' : 'opacity-80'
                    }`}
                    style={{
                      borderColor: isActive ? theme.primary : '#321E14',
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: theme.primary }}
                      aria-hidden="true"
                    />
                    <span className="text-[10px] font-bold text-[#321E14] whitespace-nowrap truncate">
                      {t.seatShortNames[seat]}
                    </span>
                    <span className="font-mono text-[10px] font-extrabold text-[#5B4435] tabular-nums shrink-0">
                      {finCount}/4
                    </span>
                  </div>
                );
              })}
            </div>

            {isOnline && room && (
              <div className="flex sm:hidden justify-between items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={handleCopyRoomLink}
                  className="px-3 py-1 rounded-xl bg-[#FAF0DC] border border-[#321E14]/35 text-[11px] font-mono font-extrabold text-[#321E14] cursor-pointer whitespace-nowrap shadow-sm"
                >
                  {copiedRoomLink ? t.copiedInvite : t.roomInviteMobile(room.roomCode)}
                </button>
              </div>
            )}

            {wsReconnecting && (
              <div className="pointer-events-auto self-center px-3.5 py-1.5 rounded-full bg-[#FAB4B4] border border-[#321E14] text-xs font-bold text-[#321E14] shadow-md">
                {t.reconnectingBanner}
              </div>
            )}
          </header>

          {/* Bottom Interactive Action Bar + Optional Popover Drawers */}
          <div className="flex flex-col items-center gap-2 pb-0.5">
            {logOpen && (
              <div className="pointer-events-auto w-full max-w-[min(28rem,calc(100vw-1rem))] bg-[#FAF0DC]/96 border-2 border-[#321E14] rounded-2xl p-3 shadow-xl space-y-1.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-[#321E14]/15">
                  <span className="font-display text-xs font-extrabold uppercase tracking-wide text-[#321E14]">
                    {t.matchLogTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRulesOpen(true)}
                    className="sm:hidden text-xs font-bold text-[#F15F57] cursor-pointer"
                  >
                    {t.rulesButton}
                  </button>
                </div>
                <div className="max-h-[min(9rem,24dvh)] overflow-y-auto custom-scrollbar space-y-1.5 text-xs text-[#321E14] pr-1.5">
                  {activeGameState.logs.slice(0, 12).map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span
                        className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: SEAT_THEMES[entry.seat].primary }}
                        aria-hidden="true"
                      />
                      <span className="leading-snug">{formatGameLog(lang, entry)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isOnline && room && chatOpen && (
              <div className="pointer-events-auto w-full max-w-[min(28rem,calc(100vw-1rem))] max-h-[min(15rem,44dvh)] overflow-y-auto custom-scrollbar bg-[#FAF0DC] border-2 border-[#321E14] rounded-2xl p-3 shadow-xl space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {t.quickReactions.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => handleSendChat(phrase)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAD282] text-xs font-bold text-[#321E14] hover:bg-[#F5C569] cursor-pointer whitespace-nowrap"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
                {room.chat.length > 0 && (
                  <div className="max-h-[min(6rem,20dvh)] overflow-y-auto custom-scrollbar space-y-1 text-xs text-[#321E14] pr-1.5">
                    {room.chat.slice(-6).map((msg) => (
                      <div key={msg.id}>
                        <strong>{msg.sender}:</strong> {msg.text}
                      </div>
                    ))}
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendChat(chatInput);
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={chatInput}
                    maxLength={120}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={t.chatPlaceholder}
                    aria-label={t.chatPlaceholder}
                    className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-[#321E14]/35 bg-[#FFF9ED] text-base sm:text-xs font-medium text-[#321E14] focus:outline-none focus:border-[#321E14]"
                  />
                  <button
                    type="submit"
                    aria-label={t.chatSendAria}
                    className="w-11 h-11 rounded-xl bg-[#321E14] text-[#FAF0DC] flex items-center justify-center hover:bg-[#462B1D] cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            <div className="flex items-center justify-center gap-1.5 sm:gap-2 max-w-full">
              {/* Compact Tactile Dice + Roll Button + Whisper Prompt */}
              <div className="pointer-events-auto inline-flex items-center gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-2xl bg-[#FAF0DC]/95 border-2 border-[#321E14]/45 text-xs sm:text-sm font-bold text-[#321E14] shadow-lg min-w-0 max-w-full">
                {/* Interactive Dice Faces */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {(showTwoDice
                    ? activeGameState.lastDice.slice(0, 2)
                    : activeGameState.lastDice.slice(0, 1)
                  ).map((val, idx) => {
                    const isRemaining =
                      activeGameState.phase === 'MOVE' &&
                      activeGameState.remainingDice.some(
                        (rem, rIdx) => rem === val && (rIdx === idx || activeGameState.remainingDice.length === 1)
                      );
                    const canFilter =
                      canHumanAct &&
                      activeGameState.phase === 'MOVE' &&
                      activeGameState.remainingDice.length === 2 &&
                      activeGameState.remainingDice[0] !== activeGameState.remainingDice[1];
                    const remIdx = canFilter
                      ? activeGameState.remainingDice.indexOf(val)
                      : -1;
                    const isUsed = activeGameState.phase === 'MOVE' && !isRemaining;

                    return (
                      <DieFace
                        key={idx}
                        compact
                        value={val}
                        rolling={rollingAnim}
                        used={isUsed}
                        active={remIdx >= 0 && selectedDieFilter === remIdx}
                        onClick={
                          canFilter && remIdx >= 0
                            ? () =>
                                setSelectedDieFilter((prev) =>
                                  prev === remIdx ? null : remIdx
                                )
                            : canHumanAct && activeGameState.phase === 'ROLL'
                              ? handleRoll
                              : undefined
                        }
                        label={
                          canFilter
                            ? t.dieFilterTitle(val)
                            : canHumanAct && activeGameState.phase === 'ROLL'
                              ? t.rollDiceBtn
                              : undefined
                        }
                      />
                    );
                  })}
                </div>

                {canHumanAct && activeGameState.phase === 'ROLL' ? (
                  <button
                    type="button"
                    onClick={handleRoll}
                    disabled={rollingAnim}
                    className="h-10 px-3.5 rounded-xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 hover:bg-[#DF4E46] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Dices className="w-4 h-4 shrink-0" />
                    {t.rollDiceBtn}
                  </button>
                ) : (
                  <span className="truncate flex-1 min-w-0 sm:flex-initial">
                    {canHumanAct && activeGameState.phase === 'MOVE'
                      ? selectedHorse
                        ? t.promptChooseCell
                        : t.promptPickHorse(activeGameState.remainingDice.join(' & '))
                      : activeGameState.phase === 'NO_MOVES'
                        ? t.promptNoMoves
                        : currentPlayer.control === 'bot'
                          ? t.promptBotThinking(currentPlayer.name)
                          : t.promptWaitingPlayer(currentPlayer.name)}
                  </span>
                )}
              </div>

              {isOnline && room && (
                <button
                  type="button"
                  onClick={() => {
                    setChatOpen((o) => !o);
                    setUnreadChat(0);
                  }}
                  className={`pointer-events-auto relative h-11 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap ${
                    chatOpen
                      ? 'bg-[#321E14] border-[#321E14] text-[#FAF0DC]'
                      : 'bg-[#FAF0DC] border-[#321E14]/45 text-[#321E14] hover:bg-[#FAD282]'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span className="hidden sm:inline">{t.chatButton}</span>
                  {unreadChat > 0 && !chatOpen && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F15F57] text-[#FAF0DC] text-[10px] font-extrabold font-mono flex items-center justify-center">
                      {unreadChat > 9 ? '9+' : unreadChat}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} lang={lang} onClose={() => setRulesOpen(false)} />

      <RecordsModal
        open={recordsOpen}
        initialTab={recordsTab}
        lang={lang}
        user={firebaseUser}
        authReady={authReady}
        playerProfile={playerProfile}
        favoriteCharacter={seatCharacters[3]}
        localHistory={localHistory}
        onClose={() => setRecordsOpen(false)}
        onSignIn={async () => {
          await signInWithGoogle();
        }}
        onSignOut={async () => {
          await signOutUser();
        }}
        onSaveProfile={async (name, diff) => {
          const cleanName = name.replace(/\s+/g, ' ').trim().slice(0, 24);
          const nextProf: PlayerProfile = {
            ...playerProfile,
            displayName: cleanName,
            botDifficulty: diff,
          };
          setPlayerProfile(nextProf);
          writePlayerProfile(nextProf);
          if (cleanName) {
            setPlayerName(cleanName);
          }
          setLocalPlayers((prev) => {
            const next = { ...prev };
            CLOCKWISE_SEATS.forEach((s) => {
              next[s] = { ...next[s], botDifficulty: diff };
            });
            return next;
          });
          if (firebaseUser) {
            await saveCloudProfilePreferences(firebaseUser, nextProf, seatCharacters[3]);
          }
        }}
      />

      <PauseModal
        open={screen === 'PAUSED'}
        lang={lang}
        onChangeLang={handleChangeLang}
        isOnline={isOnline}
        isHost={isHost}
        onResume={() => setScreen('PLAYING')}
        onRestart={handleRestart}
        onBackToLobby={handleBackToLobby}
        onQuitToTitle={handleQuitToTitle}
      />

      {screen !== 'PREGAME' && (
        <VictoryModal
          lang={lang}
          onChangeLang={handleChangeLang}
          gameState={activeGameState}
          isOnline={isOnline}
          isHost={isHost}
          muted={muted}
          onToggleMute={toggleMute}
          onPlayAgain={handleRestart}
          onBackToLobby={handleBackToLobby}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {showBootScreen && (
        <BootScreen
          lang={lang}
          onChangeLang={handleChangeLang}
          sceneReady={sceneReady}
          parallaxRef={bootParallaxRef}
          onStartLeave={() => setBootLeaving(true)}
          onComplete={() => setShowBootScreen(false)}
        />
      )}
    </div>
  );
}
