import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Copy,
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
import {
  applyMove,
  applyRoll,
  chooseBotMove,
  createInitialGameState,
  getLegalMoves,
  resolveNoMoves,
  rollDiceValues,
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
import { ScreenOverlays, type PreGameScreen } from './components/ScreenOverlays.tsx';
import { HorsePiece } from './components/HorsePiece.tsx';
import { RulesModal } from './components/RulesModal.tsx';
import { PauseModal, VictoryModal } from './components/GameModals.tsx';
import { LanguageSwitcher } from './components/LanguageSwitcher.tsx';
import { soundFx } from './utils/sound.ts';
import {
  I18N,
  LANG_OPTIONS,
  createLocalizedPlayers,
  readStoredLang,
  writeStoredLang,
  type Lang,
} from './i18n.ts';

type AppScreen = 'PREGAME' | 'PLAYING' | 'PAUSED';

function getOrCreateClientId(): string {
  const key = 'co_ca_ngua_client_id';
  const existing = window.sessionStorage.getItem(key);
  if (existing) return existing;
  const fresh = `p_${Math.random().toString(36).slice(2, 10)}`;
  window.sessionStorage.setItem(key, fresh);
  return fresh;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => readStoredLang());
  const t = I18N[lang];

  const [screen, setScreen] = useState<AppScreen>('PREGAME');
  const [preGameScreen, setPreGameScreen] = useState<PreGameScreen>('HOME');

  const [seatCharacters, setSeatCharacters] = useState<Record<SeatIndex, CharacterId>>(() =>
    readStoredCharacters()
  );
  const [localPlayers, setLocalPlayers] = useState<Record<SeatIndex, PlayerConfig>>(() =>
    createLocalizedPlayers(readStoredLang(), readStoredCharacters())
  );
  const [localDiceMode, setLocalDiceMode] = useState<DiceMode>('two');

  // Local game state
  const [localGameState, setLocalGameState] = useState<GameState>(() =>
    createInitialGameState({
      diceMode: 'two',
      players: createLocalizedPlayers(readStoredLang(), readStoredCharacters()),
    })
  );

  // Online multiplayer state
  const [clientId] = useState<string>(() =>
    typeof window !== 'undefined' ? getOrCreateClientId() : 'server'
  );
  const [playerName, setPlayerName] = useState(() => I18N[readStoredLang()].defaultOnlinePlayer);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [mySeat, setMySeat] = useState<SeatIndex | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [wsConnecting, setWsConnecting] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [copiedRoomLink, setCopiedRoomLink] = useState(false);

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
  const [muted, setMuted] = useState(() => soundFx.muted);
  const [rulesOpen, setRulesOpen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingActionRef = useRef<ClientToServerMessage | null>(null);

  const isOnline = Boolean(room && room.status === 'PLAYING');
  const activeGameState: GameState =
    isOnline && room?.gameState ? room.gameState : localGameState;
  const isHost = Boolean(room && room.hostClientId === clientId);

  const sceneMode: SceneMode = useMemo(() => {
    if (screen !== 'PREGAME' && activeGameState.phase === 'GAME_OVER') {
      return 'VICTORY';
    }
    if (screen === 'PLAYING' || screen === 'PAUSED') {
      return 'PLAYING';
    }
    return 'SHOWCASE';
  }, [screen, activeGameState.phase]);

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

  const handleChangeLang = useCallback(
    (nextLang: Lang) => {
      writeStoredLang(nextLang);
      setLang(nextLang);
      setLocalPlayers(createLocalizedPlayers(nextLang, seatCharacters));
      setPlayerName((prev) => {
        const defaults = new Set(Object.values(I18N).map((item) => item.defaultOnlinePlayer));
        return defaults.has(prev) ? I18N[nextLang].defaultOnlinePlayer : prev;
      });
    },
    [seatCharacters]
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

  // Handle ?autostart=1 and ?room=CODE query parameters on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setJoinCodeInput(roomParam.toUpperCase());
      setPreGameScreen('ONLINE_ENTRY');
      return;
    }
    if (params.get('autostart') === '1') {
      const fresh = createInitialGameState({
        diceMode: 'two',
        players: createLocalizedPlayers(readStoredLang(), readStoredCharacters()),
      });
      setLocalGameState(fresh);
      setScreen('PLAYING');
    }
  }, []);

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

  // WebSocket helper
  const sendWs = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const ensureWsAndSend = useCallback(
    (initialMsg: ClientToServerMessage) => {
      setOnlineError(null);
      if (sendWs(initialMsg)) return;

      setWsConnecting(true);
      pendingActionRef.current = initialMsg;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnecting(false);
        if (pendingActionRef.current) {
          ws.send(JSON.stringify(pendingActionRef.current));
          pendingActionRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerToClientMessage;
        } catch {
          return;
        }

        if (msg.type === 'room:error') {
          setOnlineError(msg.message);
          return;
        }

        if (msg.type === 'room:joined') {
          setRoom(msg.room);
          setMySeat(msg.mySeat);
          if (msg.room.status === 'PLAYING') {
            setScreen('PLAYING');
          } else {
            setScreen('PREGAME');
            setPreGameScreen('LOBBY');
          }
          return;
        }

        if (msg.type === 'room:state') {
          setRoom(msg.room);
          const foundSeat = CLOCKWISE_SEATS.find(
            (s) => msg.room.seats[s].occupantClientId === clientId
          );
          setMySeat(foundSeat ?? null);

          if (msg.room.status === 'PLAYING') {
            setScreen((prev) => (prev === 'PAUSED' ? 'PAUSED' : 'PLAYING'));
          } else {
            setScreen('PREGAME');
            setPreGameScreen('LOBBY');
          }

          if (msg.event === 'rolled') {
            soundFx.playDiceRoll();
            setRollSignal((n) => n + 1);
            setRollingAnim(true);
            setTimeout(() => setRollingAnim(false), 380);
          } else if (msg.event === 'kicked') {
            soundFx.playKick();
          } else if (msg.event === 'won') {
            soundFx.playVictory();
          } else if (msg.event === 'moved') {
            soundFx.playHop();
          }
        }
      };

      ws.onerror = () => {
        setWsConnecting(false);
        setOnlineError(I18N[lang].wsConnectError);
      };

      ws.onclose = () => {
        setWsConnecting(false);
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
      };
    },
    [clientId, sendWs]
  );

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  // Local AI & NO_MOVES automation loop
  useEffect(() => {
    if (screen !== 'PLAYING' || isOnline) return;
    const gs = localGameState;
    if (gs.phase === 'GAME_OVER') return;

    if (gs.phase === 'NO_MOVES') {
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
    const aiPlayers = createLocalizedPlayers(lang, seatCharacters);
    setLocalPlayers(aiPlayers);
    const fresh = createInitialGameState({
      diceMode: localDiceMode,
      players: aiPlayers,
    });
    setLocalGameState(fresh);
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setScreen('PLAYING');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [localDiceMode, lang, seatCharacters]);

  const handleStartLocalCustom = useCallback(() => {
    const withChars = { ...localPlayers };
    CLOCKWISE_SEATS.forEach((s) => {
      withChars[s] = { ...withChars[s], character: seatCharacters[s] };
    });
    const fresh = createInitialGameState({
      diceMode: localDiceMode,
      players: withChars,
    });
    setLocalGameState(fresh);
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setScreen('PLAYING');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [localDiceMode, localPlayers, seatCharacters]);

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
      withChars[s] = { ...withChars[s], character: seatCharacters[s] };
    });
    const fresh = createInitialGameState({
      diceMode: localDiceMode,
      players: withChars,
    });
    setLocalGameState(fresh);
    setScreen('PLAYING');
  }, [isOnline, sendWs, localDiceMode, localPlayers, seatCharacters]);

  const handleQuitToTitle = useCallback(() => {
    setSelectedHorse(null);
    setSelectedDieFilter(null);
    setChatOpen(false);
    if (room) {
      sendWs({ type: 'room:leave' });
      setRoom(null);
      setMySeat(null);
    }
    setScreen('PREGAME');
    setPreGameScreen('HOME');
  }, [room, sendWs]);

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
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (isInput) return;

      if (rulesOpen) {
        if (e.key === 'Escape') setRulesOpen(false);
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
    rulesOpen,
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

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#AA6048] select-none">
      {/* Full-Viewport 3D Toy Tabletop & Cosmic Victory Canvas */}
      <div className="fixed inset-0 z-0">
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
        />
      </div>

      {/* SCREENS 01, 02, 03 — Home, Game Mode, Local Setup, Online Entry, Lobby */}
      {screen === 'PREGAME' && (
        <ScreenOverlays
          lang={lang}
          onChangeLang={handleChangeLang}
          preGameScreen={preGameScreen}
          onNavigate={setPreGameScreen}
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
          onStartQuickPlay={handleStartVsAiOrQuick}
          onStartVsAi={handleStartVsAiOrQuick}
          onStartLocalCustom={handleStartLocalCustom}
          onOpenRules={() => setRulesOpen(true)}
          muted={muted}
          onToggleMute={toggleMute}
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          joinCodeInput={joinCodeInput}
          onChangeJoinCodeInput={setJoinCodeInput}
          room={room}
          myClientId={clientId}
          mySeat={mySeat}
          onlineError={onlineError}
          wsConnecting={wsConnecting}
          onCreateRoom={() =>
            ensureWsAndSend({
              type: 'room:create',
              playerName: playerName || t.defaultOnlinePlayer,
              diceMode: localDiceMode,
              clientId,
              seatCharacters,
            })
          }
          onJoinRoom={() =>
            ensureWsAndSend({
              type: 'room:join',
              roomCode: joinCodeInput.trim().toUpperCase(),
              playerName: playerName || t.defaultOnlinePlayer,
              clientId,
            })
          }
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

      {/* SCREEN 04 — Pure 3D Tabletop HUD (No bottom control panel; click dice directly on board) */}
      {screen !== 'PREGAME' && activeGameState.phase !== 'GAME_OVER' && (
        <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4">
          {/* Top HUD Bar */}
          <header className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              {/* Active Turn Banner */}
              <div
                className="pointer-events-auto flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-[#FAF0DC] border-2 shadow-lg min-w-0"
                style={{ borderColor: currentTheme.primary }}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-[#321E14]/15"
                  style={{ backgroundColor: currentTheme.light }}
                >
                  <HorsePiece
                    seat={activeGameState.currentSeat}
                    horseId={0}
                    character={currentPlayer.character ?? activeSeatCharacters[activeGameState.currentSeat]}
                    size={28}
                    lang={lang}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#5B4435]">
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
                  <div className="font-display text-sm sm:text-base font-extrabold text-[#321E14] truncate">
                    {currentPlayer.name}
                    {isOnline && mySeat === activeGameState.currentSeat ? ` ${t.youTag}` : ''}
                  </div>
                </div>

                {isOnline && room && (
                  <div className="hidden sm:flex items-center gap-1.5 pl-2.5 ml-1 border-l border-[#321E14]/20">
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

              {/* Right Utility Buttons */}
              <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                <div className="hidden sm:block">
                  <LanguageSwitcher lang={lang} onChange={handleChangeLang} compact />
                </div>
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
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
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
            <div className="grid grid-cols-4 lg:hidden gap-1.5 pointer-events-auto">
              {CLOCKWISE_SEATS.map((seat) => {
                const player = activeGameState.players[seat];
                const theme = SEAT_THEMES[seat];
                if (player.control === 'off') {
                  return (
                    <div
                      key={seat}
                      className="px-2 py-1 rounded-xl border border-[#321E14]/25 bg-[#FAF0DC]/70 text-[11px] font-semibold text-[#5B4435] text-center truncate opacity-60"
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
                    className={`px-1.5 py-1 rounded-xl border-2 bg-[#FAF0DC] flex items-center justify-center gap-1 shadow-sm min-w-0 ${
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
                    <span className="text-[11px] font-bold text-[#321E14] whitespace-nowrap truncate">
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
              <div className="flex lg:hidden justify-start pointer-events-auto">
                <button
                  type="button"
                  onClick={handleCopyRoomLink}
                  className="px-3 py-1 rounded-xl bg-[#FAF0DC] border border-[#321E14]/35 text-[11px] font-mono font-extrabold text-[#321E14] cursor-pointer whitespace-nowrap shadow-sm"
                >
                  {copiedRoomLink ? t.copiedInvite : t.roomInviteMobile(room.roomCode)}
                </button>
              </div>
            )}
          </header>

          {/* Subtle Bottom Whisper Prompt + Online Chat Toggle (No Control Panel) */}
          <div className="flex flex-col items-center gap-2 pb-1">
            {isOnline && room && chatOpen && (
              <div className="pointer-events-auto w-full max-w-md bg-[#FAF0DC] border-2 border-[#321E14] rounded-2xl p-3 shadow-xl space-y-2">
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
                  <div className="max-h-20 overflow-y-auto space-y-1 text-xs text-[#321E14]">
                    {room.chat.slice(-4).map((msg) => (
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
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-[#321E14]/35 bg-[#FFF9ED] text-xs font-medium text-[#321E14] focus:outline-none focus:border-[#321E14]"
                  />
                  <button
                    type="submit"
                    aria-label={t.chatSendAria}
                    className="w-11 h-10 rounded-xl bg-[#321E14] text-[#FAF0DC] flex items-center justify-center hover:bg-[#462B1D] cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            <div className="flex items-center justify-center gap-2 flex-wrap">
              <div className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FAF0DC]/95 border border-[#321E14]/45 text-xs sm:text-sm font-bold text-[#321E14] shadow-md">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      canHumanAct && activeGameState.phase === 'ROLL'
                        ? '#F15F57'
                        : currentTheme.primary,
                  }}
                  aria-hidden="true"
                />
                <span>
                  {canHumanAct && activeGameState.phase === 'ROLL'
                    ? t.promptRollDice
                    : canHumanAct && activeGameState.phase === 'MOVE'
                      ? selectedHorse
                        ? t.promptChooseCell
                        : t.promptPickHorse(activeGameState.remainingDice.join(' & '))
                      : activeGameState.phase === 'NO_MOVES'
                        ? t.promptNoMoves
                        : currentPlayer.control === 'bot'
                          ? t.promptBotThinking(currentPlayer.name)
                          : t.promptWaitingPlayer(currentPlayer.name)}
                </span>

                {/* Compact optional die-filter pills only when human has 2 different dice */}
                {canHumanAct &&
                  activeGameState.phase === 'MOVE' &&
                  activeGameState.remainingDice.length === 2 &&
                  activeGameState.remainingDice[0] !== activeGameState.remainingDice[1] && (
                    <span className="inline-flex items-center gap-1 pl-1.5 border-l border-[#321E14]/20">
                      {activeGameState.remainingDice.map((d, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setSelectedDieFilter((prev) => (prev === idx ? null : idx))
                          }
                          className={`w-6 h-6 rounded-md font-mono text-xs font-extrabold cursor-pointer transition-colors ${
                            selectedDieFilter === idx
                              ? 'bg-[#F15F57] text-[#FAF0DC]'
                              : 'bg-[#FAD282] text-[#321E14] hover:bg-[#F5C569]'
                          }`}
                          title={t.dieFilterTitle(d)}
                        >
                          {d}
                        </button>
                      ))}
                    </span>
                  )}
              </div>

              {isOnline && room && (
                <button
                  type="button"
                  onClick={() => setChatOpen((o) => !o)}
                  className={`pointer-events-auto h-9 px-3.5 rounded-full border text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap ${
                    chatOpen
                      ? 'bg-[#321E14] border-[#321E14] text-[#FAF0DC]'
                      : 'bg-[#FAF0DC] border-[#321E14]/45 text-[#321E14] hover:bg-[#FAD282]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  {t.chatButton}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} lang={lang} onClose={() => setRulesOpen(false)} />

      <PauseModal
        open={screen === 'PAUSED'}
        lang={lang}
        onChangeLang={handleChangeLang}
        isOnline={isOnline}
        isHost={isHost}
        onResume={() => setScreen('PLAYING')}
        onRestart={handleRestart}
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
          onQuitToTitle={handleQuitToTitle}
        />
      )}
    </div>
  );
}
