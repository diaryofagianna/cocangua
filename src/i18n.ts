import type { SeatIndex } from './game/boardGeometry.ts';
import type { CharacterId } from './game/characters.ts';
import { DEFAULT_SEAT_CHARACTERS } from './game/characters.ts';
import type { BotDifficulty, DiceMode, GameLogEntry, SeatControl } from './game/rules.ts';

export type Lang = 'vn' | 'ru' | 'en';

export const LANG_OPTIONS: { code: Lang; label: string; htmlLang: string }[] = [
  { code: 'vn', label: 'VN', htmlLang: 'vi' },
  { code: 'ru', label: 'RU', htmlLang: 'ru' },
  { code: 'en', label: 'EN', htmlLang: 'en' },
];

const LANG_STORAGE_KEY = 'co_ca_ngua_lang';

export function readStoredLang(): Lang {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'vn';
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === 'vn' || raw === 'ru' || raw === 'en') return raw;
    return 'vn';
  } catch {
    return 'vn';
  }
}

export function writeStoredLang(lang: Lang): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export interface Translations {
  docTitle: string;
  brandTitle: string;
  brandSubtitle: string;
  rulesButton: string;
  muteOn: string;
  muteOff: string;
  bootLoading: string;
  bootReady: string;
  bootEnter: string;
  bootImageAlt: string;
  startPlaying: string;
  playWithFriends: string;
  onlineComingSoon: string;
  homeHint: string;
  backLabel: string;
  modeTitle: string;
  localSetupTitle: string;
  onlineEntryTitle: string;
  lobbyTitle: string;
  modeVsAiTitle: string;
  modeVsAiDesc: string;
  modeOnlineTitle: string;
  modeOnlineDesc: string;
  modeLocalTitle: string;
  modeLocalDesc: string;
  modeQuickTitle: string;
  modeQuickDesc: string;
  defaultDiceLabel: string;
  twoDiceTrad: string;
  twoDiceShort: string;
  oneDice: string;
  botDifficultyLabel: string;
  botCasual: string;
  botSmart: string;
  careerStats: (games: number, wins: number, kicks: number) => string;
  ctrlHuman: string;
  ctrlBot: string;
  ctrlOff: string;
  needTwoTeams: string;
  enter3dBoard: string;
  displayNameLabel: string;
  displayNamePlaceholder: string;
  createRoom: string;
  roomCodePlaceholder: string;
  roomCodeAria: string;
  pasteRoomCode: string;
  pasteFailedHint: string;
  resumeSavedRoomBtn: (code: string) => string;
  joinRoom: string;
  roomLookupFound: (players: number, openSeats: number) => string;
  roomLookupPlaying: string;
  roomLookupMissing: string;
  inviteCodeLabel: string;
  copiedInvite: string;
  copyInvite: string;
  copyCodeOnly: string;
  copiedCodeOnly: string;
  shareInviteNative: string;
  youTag: string;
  hostTag: string;
  statusReady: string;
  statusReconnecting: string;
  statusBot: string;
  statusClosed: string;
  statusWaiting: string;
  chooseSeat: string;
  seatWaitShort: string;
  seatBotShort: string;
  seatOffShort: string;
  diceModeLabel: string;
  startMatch: string;
  waitingForHost: string;
  reconnectingBanner: string;
  turnLabel: (turn: number) => string;
  bonusRollBadge: string;
  inviteShort: string;
  copiedShort: string;
  roomInviteMobile: (code: string) => string;
  playingStatus: string;
  closedSeat: string;
  resetCameraTitle: string;
  pauseTitle: string;
  rollDiceBtn: string;
  promptRollDice: string;
  promptChooseCell: string;
  promptPickHorse: (dice: string) => string;
  promptNoMoves: string;
  promptBotThinking: (name: string) => string;
  promptWaitingPlayer: (name: string) => string;
  dieFilterTitle: (val: number) => string;
  matchLogButton: string;
  matchLogTitle: string;
  chatButton: string;
  chatPlaceholder: string;
  chatSendAria: string;
  quickReactions: string[];
  pauseModalTitle: string;
  pauseOnlineNote: string;
  pauseLocalNote: string;
  resumeGame: string;
  restartGame: string;
  backToLobby: string;
  backToHome: string;
  victoryKicker: string;
  victoryWinner: (name: string) => string;
  victoryStatsTurns: (turns: number) => string;
  victoryStatsKicks: (kicks: number) => string;
  rankLabel: (rank: number) => string;
  playAgain: string;
  shareResult: string;
  copiedResult: string;
  shareSummary: (name: string, colorName: string, turns: number, kicks: number) => string;
  rulesModalTitle: string;
  rulesCloseAria: string;
  rulesAcknowledge: string;
  rulesSections: { title: string; body: string }[];
  webglErrorTitle: string;
  webglErrorDesc: string;
  horseAria: (seatName: string, num: number) => string;
  pieceAria: (charName: string, seatName: string, num: number) => string;
  characterSelectorTitle: string;
  characterPickerTitle: (seatLabel: string) => string;
  characterPickerHint: string;
  characterCloseAria: string;
  characterNames: Record<CharacterId, string>;
  characterTaglines: Record<CharacterId, string>;
  seatNames: Record<SeatIndex, string>;
  seatShortNames: Record<SeatIndex, string>;
  defaultPlayerYou: (seatName: string) => string;
  defaultPlayerBot: (seatName: string) => string;
  defaultPlayerHuman: (seatName: string) => string;
  defaultOnlinePlayer: string;
  wsConnectError: string;
  connectingRoomStatus: string;
  wakingServerTitle: string;
  wakingServerDesc: string;
  logTemplates: {
    start: (actor: string) => string;
    roll: (actor: string, dice: string) => string;
    roll_bonus: (actor: string, dice: string) => string;
    skip_bonus: (actor: string) => string;
    skip_pass: (actor: string, next: string) => string;
    kick: (actor: string, target: string) => string;
    deploy: (actor: string) => string;
    finish: (actor: string, slot: number) => string;
    move: (actor: string, steps: number) => string;
    move_gate: (actor: string, steps: number) => string;
    win: (actor: string) => string;
  };
  recordsButton: string;
  recordsModalTitle: string;
  recordsCloseAria: string;
  recordsTabProfile: string;
  recordsTabHistory: string;
  recordsTabLeaderboard: string;
  recordsSignInGoogle: string;
  recordsSignOut: string;
  recordsGuestHint: string;
  recordsCloudSynced: string;
  recordsSaveProfile: string;
  recordsSavedNotice: string;
  recordsStatGames: string;
  recordsStatWins: string;
  recordsStatWinRate: string;
  recordsStatKicks: string;
  recordsHistoryEmpty: string;
  recordsHistoryGuestNote: string;
  recordsWonBadge: string;
  recordsLostBadge: string;
  recordsModeAi: string;
  recordsModeLocal: string;
  recordsModeOnline: string;
  recordsDeleteMatch: string;
  recordsLeaderboardEmpty: string;
  recordsLeaderboardLoading: string;
  recordsLeaderboardError: string;
  recordsRefresh: string;
  recordsAuthPopupBlocked: string;
  recordsAuthUnauthorizedDomain: string;
  recordsAuthFailed: string;
}

const VN: Translations = {
  docTitle: 'Cờ Cá Ngựa 3D — 12 Con Giáp',
  brandTitle: 'CỜ CÁ NGỰA',
  brandSubtitle: '12 Con Giáp · Bàn cờ 3D',
  rulesButton: 'Luật chơi',
  muteOn: 'Bật âm thanh',
  muteOff: 'Tắt âm thanh',
  bootLoading: 'Đang chuẩn bị bàn cờ 3D...',
  bootReady: 'Sẵn sàng vào bàn cờ',
  bootEnter: 'Vào bàn cờ',
  bootImageAlt: 'Trái Đất đồ chơi và bốn quân cá ngựa sắc màu bay giữa vũ trụ',
  startPlaying: 'Bắt đầu chơi',
  playWithFriends: 'Chơi cùng bạn bè',
  onlineComingSoon: 'Chơi Online · Sắp ra mắt',
  homeHint: 'Kéo để xoay bàn cờ 3D · Chạm Dê Ngủ hoặc nhấn Space để vào bàn',
  backLabel: 'Quay lại',
  modeTitle: 'Chọn chế độ chơi',
  localSetupTitle: 'Chơi chung một thiết bị',
  onlineEntryTitle: 'Chơi cùng bạn bè Online',
  lobbyTitle: 'Phòng chờ trực tuyến',
  modeVsAiTitle: 'Chơi với máy',
  modeVsAiDesc: 'Một người đấu cùng 3 đối thủ AI.',
  modeOnlineTitle: 'Chơi cùng bạn',
  modeOnlineDesc: 'Tạo phòng riêng và gửi mã mời qua trình duyệt.',
  modeLocalTitle: 'Chơi chung thiết bị',
  modeLocalDesc: '2–4 người chơi thay phiên ngay trên cùng một máy.',
  modeQuickTitle: 'Chơi nhanh',
  modeQuickDesc: 'Vào ngay bàn đấu 4 quân chuẩn truyền thống.',
  defaultDiceLabel: 'Thiết lập xúc xắc',
  twoDiceTrad: '2 Xúc xắc (Truyền thống)',
  twoDiceShort: '2 Xúc xắc',
  oneDice: '1 Xúc xắc',
  botDifficultyLabel: 'Độ khó máy AI',
  botCasual: 'Vui vẻ',
  botSmart: 'Thông minh',
  careerStats: (games, wins, kicks) =>
    `${games} ván · ${wins} thắng · ${kicks} pha đá`,
  ctrlHuman: 'Người',
  ctrlBot: 'Máy',
  ctrlOff: 'Tắt',
  needTwoTeams: 'Cần bật ít nhất 2 đội để bắt đầu ván đấu.',
  enter3dBoard: 'Vào bàn cờ 3D',
  displayNameLabel: 'Tên hiển thị của bạn',
  displayNamePlaceholder: 'Ví dụ: Minh Anh',
  createRoom: 'Tạo phòng mới',
  roomCodePlaceholder: 'Mã hoặc dán link mời...',
  roomCodeAria: 'Nhập mã phòng hoặc dán link mời',
  pasteRoomCode: 'Dán mã',
  pasteFailedHint: 'Hãy chạm vào ô mã phòng rồi chọn Dán liên kết hoặc mã mời.',
  resumeSavedRoomBtn: (code) => `Vào lại phòng ${code}`,
  joinRoom: 'Vào phòng',
  roomLookupFound: (players, openSeats) =>
    `Phòng đang mở · ${players} người đã vào · còn ${openSeats} chỗ`,
  roomLookupPlaying: 'Trận đấu đang diễn ra — vào làm khán giả hoặc nối lại chỗ cũ',
  roomLookupMissing: 'Không tìm thấy phòng có mã này',
  inviteCodeLabel: 'Mã phòng mời bạn bè',
  copiedInvite: 'Đã chép link mời',
  copyInvite: 'Sao chép link mời',
  copyCodeOnly: 'Chép mã',
  copiedCodeOnly: 'Đã chép mã',
  shareInviteNative: 'Chia sẻ',
  youTag: '(Bạn)',
  hostTag: 'Chủ phòng',
  statusReady: 'Sẵn sàng',
  statusReconnecting: 'Đang nối lại',
  statusBot: 'Máy AI',
  statusClosed: 'Đóng',
  statusWaiting: 'Chờ người chơi',
  chooseSeat: 'Chọn',
  seatWaitShort: 'Chờ',
  seatBotShort: 'Máy',
  seatOffShort: 'Đóng',
  diceModeLabel: 'Chế độ xúc xắc',
  startMatch: 'Bắt đầu ván đấu',
  waitingForHost: 'Đang chờ chủ phòng nhấn Bắt đầu...',
  reconnectingBanner: 'Mất kết nối tạm thời, đang tự động nối lại phòng...',
  turnLabel: (turn) => `Lượt ${turn}`,
  bonusRollBadge: '+1 Lượt',
  inviteShort: 'Mời bạn',
  copiedShort: 'Đã chép',
  roomInviteMobile: (code) => `Phòng ${code} · Mời`,
  playingStatus: 'Đang đi',
  closedSeat: 'Đóng',
  resetCameraTitle: 'Đặt lại góc nhìn (R)',
  pauseTitle: 'Tạm dừng (P)',
  rollDiceBtn: 'Tung xúc xắc',
  promptRollDice: 'Chạm xúc xắc giữa bàn hoặc nhấn Tung',
  promptChooseCell: 'Chạm ô sáng để đi quân',
  promptPickHorse: (dice) => `Đã tung ${dice} · Chạm quân sáng để đi`,
  promptNoMoves: 'Hết nước đi hợp lệ, đang chuyển lượt...',
  promptBotThinking: (name) => `${name} đang đi quân...`,
  promptWaitingPlayer: (name) => `Đang chờ ${name}...`,
  dieFilterTitle: (val) => `Chỉ đi bằng xúc xắc ${val}`,
  matchLogButton: 'Diễn biến',
  matchLogTitle: 'Nhật ký ván đấu',
  chatButton: 'Trò chuyện',
  chatPlaceholder: 'Nhắn với bạn bè...',
  chatSendAria: 'Gửi tin nhắn',
  quickReactions: ['Hay quá!', 'Xin nhẹ tay!', 'Đá bay chuồng!', 'Hên xì!'],
  pauseModalTitle: 'Tạm dừng ván cờ',
  pauseOnlineNote: 'Phòng chơi trực tuyến vẫn đang mở kết nối.',
  pauseLocalNote: 'Vị trí các quân cờ 3D vẫn được giữ nguyên.',
  resumeGame: 'Tiếp tục chơi',
  restartGame: 'Chơi lại từ đầu',
  backToLobby: 'Về phòng chờ',
  backToHome: 'Về Home',
  victoryKicker: 'Mùi Đá Ngọ · Vinh danh nhà vô địch',
  victoryWinner: (name) => `${name} chiến thắng!`,
  victoryStatsTurns: (turns) => `${turns} lượt`,
  victoryStatsKicks: (kicks) => `${kicks} pha đá ngựa`,
  rankLabel: (rank) => `Hạng ${rank}`,
  playAgain: 'Chơi lại',
  shareResult: 'Chia sẻ kết quả',
  copiedResult: 'Đã chép kết quả',
  shareSummary: (name, colorName, turns, kicks) =>
    `Chiến thắng Cờ Cá Ngựa 3D! ${name} (${colorName}) về nhất sau ${turns} lượt với ${kicks} pha đá ngựa.`,
  rulesModalTitle: 'Luật chơi Cờ Cá Ngựa truyền thống',
  rulesCloseAria: 'Đóng hướng dẫn luật chơi',
  rulesAcknowledge: 'Đã hiểu, vào bàn cờ',
  rulesSections: [
    {
      title: '1. Xuất quân (Ra chuồng)',
      body: 'Mỗi người có 4 quân trong chuồng. Để đưa một quân ra ô xuất phát, bạn cần tung được mặt 1 hoặc 6 (ở chế độ 2 xúc xắc, tung được Bộ đôi như 2-2, 3-3... cũng được ra quân!).',
    },
    {
      title: '2. Thưởng thêm lượt',
      body: 'Ở chế độ 2 xúc xắc: tung được Bộ đôi hoặc cặp 1 & 6 sẽ được thưởng thêm 1 lượt tung (tối đa 2 lần liên tiếp). Ở chế độ 1 xúc xắc: tung được 1 hoặc 6 sẽ có thêm lượt.',
    },
    {
      title: '3. Cấm nhảy cóc & Đá quân',
      body: 'Quân di chuyển theo chiều kim đồng hồ và không được nhảy qua đầu quân khác (kể cả quân mình hay đối thủ). Nếu dừng lại đúng ô có quân đối thủ, bạn sẽ đá quân đó bay thẳng về chuồng!',
    },
    {
      title: '4. Về cửa chuồng & Lên chuồng (1 → 6)',
      body: 'Sau một vòng bàn cờ, quân phải dừng vừa khít tại ô Cửa chuồng của mình (không được đi lố). Từ cửa chuồng, tung số nào thì vào thẳng ô số đó từ 1 đến 6 (miễn không vướng quân mình). Khi đã vào chuồng, tiến từng nấc bằng đúng số kế tiếp.',
    },
    {
      title: '5. Điều kiện thắng',
      body: 'Ai đưa đủ cả 4 quân xếp đầy vào 4 ô cao nhất trong chuồng (3, 4, 5, 6) trước sẽ giành chiến thắng!',
    },
  ],
  webglErrorTitle: 'Trình duyệt chưa hỗ trợ WebGL 3D',
  webglErrorDesc: 'Vui lòng bật tăng tốc phần cứng trong trình duyệt để hiển thị bàn cờ 3D.',
  horseAria: (seatName, num) => `Ngựa ${seatName} số ${num}`,
  pieceAria: (charName, seatName, num) => `${charName} (${seatName}) số ${num}`,
  characterSelectorTitle: 'Chọn linh vật cho 4 đội',
  characterPickerTitle: (seatLabel) => `Chọn nhân vật · Đội ${seatLabel}`,
  characterPickerHint: 'Cả 4 quân cùng màu sẽ dùng chung linh vật này',
  characterCloseAria: 'Đóng bảng chọn nhân vật',
  characterNames: {
    classic: 'Ngựa cổ điển',
    ty: 'Tý · Chuột',
    suu: 'Sửu · Trâu',
    dan: 'Dần · Hổ',
    mao: 'Mão · Mèo',
    thin: 'Thìn · Rồng',
    ty_snake: 'Tỵ · Rắn',
    ngo: 'Ngọ · Ngựa',
    mui: 'Mùi · Dê',
    than: 'Thân · Khỉ',
    dau: 'Dậu · Gà',
    tuat: 'Tuất · Chó',
    hoi: 'Hợi · Heo',
  },
  characterTaglines: {
    classic: 'Truyền thống',
    ty: 'Nhanh nhẹn',
    suu: 'Vững vàng',
    dan: 'Dũng mãnh',
    mao: 'Khéo léo',
    thin: 'Uy nghi',
    ty_snake: 'Sắc sảo',
    ngo: 'Bứt phá',
    mui: 'Hiền hòa',
    than: 'Linh hoạt',
    dau: 'Rạng rỡ',
    tuat: 'Trung thành',
    hoi: 'Sung túc',
  },
  seatNames: {
    0: 'Cam Quýt',
    1: 'Tím Hoàng Gia',
    2: 'Đỏ San Hô',
    3: 'Xanh Ngọc',
  },
  seatShortNames: {
    0: 'Cam',
    1: 'Tím',
    2: 'Đỏ',
    3: 'Xanh',
  },
  defaultPlayerYou: (seatName) => `Bạn (${seatName})`,
  defaultPlayerBot: (seatName) => `Máy ${seatName}`,
  defaultPlayerHuman: (seatName) => `Người chơi ${seatName}`,
  defaultOnlinePlayer: 'Người chơi',
  wsConnectError: 'Không thể kết nối máy chủ phòng chơi.',
  connectingRoomStatus: 'Đang kết nối máy chủ phòng chơi...',
  wakingServerTitle: 'Đang đánh thức máy chủ',
  wakingServerDesc: 'Máy chủ miễn phí có thể cần khoảng 45–60 giây để khởi động lại sau khi ngủ. Vui lòng giữ màn hình này, yêu cầu sẽ tự động thử lại mà không tạo phòng trùng.',
  logTemplates: {
    start: (actor) => `${actor} mở màn ván cờ!`,
    roll: (actor, dice) => `${actor} tung được ${dice}`,
    roll_bonus: (actor, dice) => `${actor} tung được ${dice} (+1 lượt!)`,
    skip_bonus: (actor) => `${actor} hết nước nhưng vẫn được tung thêm lượt!`,
    skip_pass: (actor, next) => `${actor} hết nước, chuyển lượt cho ${next}.`,
    kick: (actor, target) => `${actor} đá bay quân của ${target} về chuồng!`,
    deploy: (actor) => `${actor} xuất chuồng 1 quân.`,
    finish: (actor, slot) => `${actor} đưa quân lên chuồng ô số ${slot}!`,
    move: (actor, steps) => `${actor} tiến ${steps} bước.`,
    move_gate: (actor, steps) => `${actor} tiến ${steps} bước tới cửa chuồng!`,
    win: (actor) => `${actor} đưa cả 4 quân về đích và chiến thắng!`,
  },
  recordsButton: 'Hồ sơ & BXH',
  recordsModalTitle: 'Hồ sơ, Lịch sử & Bảng xếp hạng',
  recordsCloseAria: 'Đóng bảng hồ sơ và xếp hạng',
  recordsTabProfile: 'Hồ sơ',
  recordsTabHistory: 'Lịch sử đấu',
  recordsTabLeaderboard: 'Xếp hạng',
  recordsSignInGoogle: 'Đăng nhập Google để đồng bộ',
  recordsSignOut: 'Đăng xuất',
  recordsGuestHint: 'Đang lưu trên trình duyệt này. Đăng nhập Google để lưu lịch sử và lên bảng xếp hạng.',
  recordsCloudSynced: 'Đã đồng bộ đám mây',
  recordsSaveProfile: 'Lưu hồ sơ',
  recordsSavedNotice: 'Đã lưu!',
  recordsStatGames: 'Số trận',
  recordsStatWins: 'Số thắng',
  recordsStatWinRate: 'Tỉ lệ thắng',
  recordsStatKicks: 'Số lần đá',
  recordsHistoryEmpty: 'Chưa có trận đấu nào được ghi lại. Hoàn thành một ván để xem lịch sử tại đây!',
  recordsHistoryGuestNote: 'Đang hiển thị lịch sử cục bộ trên thiết bị này.',
  recordsWonBadge: 'Thắng',
  recordsLostBadge: 'Về nhì/dưới',
  recordsModeAi: 'Đấu với Máy',
  recordsModeLocal: 'Cùng thiết bị',
  recordsModeOnline: 'Trực tuyến',
  recordsDeleteMatch: 'Xóa trận này',
  recordsLeaderboardEmpty: 'Chưa có người chơi nào trên bảng xếp hạng.',
  recordsLeaderboardLoading: 'Đang tải dữ liệu...',
  recordsLeaderboardError: 'Không thể tải bảng xếp hạng lúc này.',
  recordsRefresh: 'Làm mới',
  recordsAuthPopupBlocked: 'Trình duyệt đã chặn cửa sổ đăng nhập Google. Vui lòng cho phép pop-up và thử lại.',
  recordsAuthUnauthorizedDomain: 'Tên miền hiện tại chưa được cấp phép đăng nhập Google.',
  recordsAuthFailed: 'Đăng nhập Google chưa thành công. Vui lòng thử lại.',
};

const RU: Translations = {
  docTitle: 'Конные скачки 3D — 12 знаков зодиака',
  brandTitle: 'CỜ CÁ NGỰA',
  brandSubtitle: '12 знаков · 3D-доска',
  rulesButton: 'Правила',
  muteOn: 'Включить звук',
  muteOff: 'Выключить звук',
  bootLoading: 'Подготовка 3D-доски...',
  bootReady: 'Всё готово к игре',
  bootEnter: 'Войти',
  bootImageAlt: 'Игрушечная Земля и четыре фигурки коней в звёздном космосе',
  startPlaying: 'Начать игру',
  playWithFriends: 'Играть с друзьями',
  onlineComingSoon: 'Онлайн · Скоро',
  homeHint: 'Тяните, чтобы вращать 3D-доску · Коснитесь козочки или нажмите Space',
  backLabel: 'Назад',
  modeTitle: 'Выбор режима',
  localSetupTitle: 'На одном устройстве',
  onlineEntryTitle: 'Сетевая игра с друзьями',
  lobbyTitle: 'Комната ожидания',
  modeVsAiTitle: 'Против ИИ',
  modeVsAiDesc: 'Одиночный матч против 3 ботов.',
  modeOnlineTitle: 'Онлайн с друзьями',
  modeOnlineDesc: 'Создайте комнату и отправьте код друзьям.',
  modeLocalTitle: 'На одном экране',
  modeLocalDesc: '2–4 игрока ходят по очереди на одном устройстве.',
  modeQuickTitle: 'Быстрая игра',
  modeQuickDesc: 'Мгновенный старт классической партии на 4 команды.',
  defaultDiceLabel: 'Режим кубиков',
  twoDiceTrad: '2 кубика (Классика)',
  twoDiceShort: '2 кубика',
  oneDice: '1 кубик',
  botDifficultyLabel: 'Сложность ИИ',
  botCasual: 'Обычный',
  botSmart: 'Умный',
  careerStats: (games, wins, kicks) =>
    `${games} игр · ${wins} побед · ${kicks} сбиваний`,
  ctrlHuman: 'Игрок',
  ctrlBot: 'Бот',
  ctrlOff: 'Выкл',
  needTwoTeams: 'Включите минимум 2 команды для начала игры.',
  enter3dBoard: 'На 3D-доску',
  displayNameLabel: 'Ваше имя',
  displayNamePlaceholder: 'Например: Анна',
  createRoom: 'Создать комнату',
  roomCodePlaceholder: 'Код или ссылка...',
  roomCodeAria: 'Введите код или вставьте ссылку комнаты',
  pasteRoomCode: 'Вставить',
  pasteFailedHint: 'Нажмите на поле ввода и вставьте код или ссылку приглашения.',
  resumeSavedRoomBtn: (code) => `Вернуться в комнату ${code}`,
  joinRoom: 'Войти',
  roomLookupFound: (players, openSeats) =>
    `Комната открыта · игроков: ${players} · мест: ${openSeats}`,
  roomLookupPlaying: 'Матч уже идёт — можно войти зрителем или переподключиться',
  roomLookupMissing: 'Комната с таким кодом не найдена',
  inviteCodeLabel: 'Код комнаты для друзей',
  copiedInvite: 'Ссылка скопирована',
  copyInvite: 'Копировать ссылку',
  copyCodeOnly: 'Код',
  copiedCodeOnly: 'Скопирован',
  shareInviteNative: 'Поделиться',
  youTag: '(Вы)',
  hostTag: 'Хост',
  statusReady: 'Готов',
  statusReconnecting: 'Переподключение',
  statusBot: 'ИИ-бот',
  statusClosed: 'Закрыто',
  statusWaiting: 'Ожидание игрока',
  chooseSeat: 'Выбрать',
  seatWaitShort: 'Своб.',
  seatBotShort: 'Бот',
  seatOffShort: 'Выкл',
  diceModeLabel: 'Кубики',
  startMatch: 'Начать матч',
  waitingForHost: 'Ожидание старта от создателя комнаты...',
  reconnectingBanner: 'Связь потеряна, переподключаемся к комнате...',
  turnLabel: (turn) => `Ход ${turn}`,
  bonusRollBadge: '+1 бросок',
  inviteShort: 'Пригласить',
  copiedShort: 'Скопировано',
  roomInviteMobile: (code) => `Комната ${code} · Пригласить`,
  playingStatus: 'Ходит',
  closedSeat: 'Выкл',
  resetCameraTitle: 'Сбросить камеру (R)',
  pauseTitle: 'Пауза (P)',
  rollDiceBtn: 'Бросить',
  promptRollDice: 'Нажмите на кубики или кнопку Бросить',
  promptChooseCell: 'Нажмите на подсвеченную клетку для хода',
  promptPickHorse: (dice) => `Выпало ${dice} · Выберите подсвеченную фигуру`,
  promptNoMoves: 'Нет доступных ходов, передача хода...',
  promptBotThinking: (name) => `${name} делает ход...`,
  promptWaitingPlayer: (name) => `Ожидание хода: ${name}...`,
  dieFilterTitle: (val) => `Ходить только кубиком ${val}`,
  matchLogButton: 'Ходы',
  matchLogTitle: 'Журнал партии',
  chatButton: 'Чат',
  chatPlaceholder: 'Сообщение друзьям...',
  chatSendAria: 'Отправить сообщение',
  quickReactions: ['Отлично!', 'Полегче!', 'Сбил в стойло!', 'Удача!'],
  pauseModalTitle: 'Игра на паузе',
  pauseOnlineNote: 'Сетевая комната остаётся активной.',
  pauseLocalNote: 'Позиции всех 3D-фигур сохранены.',
  resumeGame: 'Продолжить',
  restartGame: 'Начать заново',
  backToLobby: 'В лобби',
  backToHome: 'На главную',
  victoryKicker: 'Муй Да Нго · Чествование победителя',
  victoryWinner: (name) => `${name} побеждает!`,
  victoryStatsTurns: (turns) => `${turns} ход.`,
  victoryStatsKicks: (kicks) => `${kicks} сбиваний`,
  rankLabel: (rank) => `Место ${rank}`,
  playAgain: 'Сыграть ещё',
  shareResult: 'Поделиться',
  copiedResult: 'Скопировано',
  shareSummary: (name, colorName, turns, kicks) =>
    `Победа в Cờ Cá Ngựa 3D! ${name} (${colorName}) финишировал первым за ${turns} ходов (${kicks} сбиваний).`,
  rulesModalTitle: 'Правила игры Cờ Cá Ngựa',
  rulesCloseAria: 'Закрыть правила',
  rulesAcknowledge: 'Понятно, к игре',
  rulesSections: [
    {
      title: '1. Выход из стойла',
      body: 'У каждого игрока 4 фишки в стойле. Чтобы вывести фигуру на старт, нужно выбросить 1 или 6 (в режиме 2 кубиков также подходит любой дубль: 2-2, 3-3 и т.д.).',
    },
    {
      title: '2. Бонусный бросок',
      body: 'С 2 кубиками: дубль или комбинация 1 и 6 дают ещё один бросок (до 2 раз подряд). С 1 кубиком: 1 или 6 дают дополнительный ход.',
    },
    {
      title: '3. Запрет перепрыгивания и Сбивание',
      body: 'Фигуры движутся по часовой стрелке и не могут перепрыгивать через другие фигуры (свои или чужие). Остановка точно на клетке соперника сбивает его обратно в стойло!',
    },
    {
      title: '4. Вход на финишную лестницу (1 → 6)',
      body: 'Пройдя круг, нужно остановиться ровно у своего входа (перешагивать нельзя). От входа выпавшее число отправляет на клетку 1–6 (если путь свободен). Внутри финиша подъём на следующую ступень только точным числом.',
    },
    {
      title: '5. Условие победы',
      body: 'Побеждает тот, кто первым расставит все 4 фигуры на верхние финишные клетки (3, 4, 5, 6)!',
    },
  ],
  webglErrorTitle: 'Браузер не поддерживает WebGL 3D',
  webglErrorDesc: 'Пожалуйста, включите аппаратное ускорение для отображения 3D-доски.',
  horseAria: (seatName, num) => `Конь ${seatName} №${num}`,
  pieceAria: (charName, seatName, num) => `${charName} (${seatName}) №${num}`,
  characterSelectorTitle: 'Выбор персонажа команды',
  characterPickerTitle: (seatLabel) => `Персонаж · ${seatLabel}`,
  characterPickerHint: 'Все 4 фишки этого цвета используют выбранного героя',
  characterCloseAria: 'Закрыть выбор персонажа',
  characterNames: {
    classic: 'Классич. конь',
    ty: 'Крыса (Тý)',
    suu: 'Бык (Sửu)',
    dan: 'Тигр (Dần)',
    mao: 'Кот (Mão)',
    thin: 'Дракон (Thìn)',
    ty_snake: 'Змея (Tỵ)',
    ngo: 'Лошадь (Ngọ)',
    mui: 'Коза (Mùi)',
    than: 'Обезьяна (Thân)',
    dau: 'Петух (Dậu)',
    tuat: 'Собака (Tuất)',
    hoi: 'Свинья (Hợi)',
  },
  characterTaglines: {
    classic: 'Традиция',
    ty: 'Проворство',
    suu: 'Стойкость',
    dan: 'Отвага',
    mao: 'Ловкость',
    thin: 'Величие',
    ty_snake: 'Мудрость',
    ngo: 'Рывок',
    mui: 'Удача',
    than: 'Игривость',
    dau: 'Яркость',
    tuat: 'Верность',
    hoi: 'Изобилие',
  },
  seatNames: {
    0: 'Мандарин',
    1: 'Фиолетовый',
    2: 'Коралловый',
    3: 'Мятный',
  },
  seatShortNames: {
    0: 'Оранж',
    1: 'Фиол.',
    2: 'Корал',
    3: 'Мята',
  },
  defaultPlayerYou: (seatName) => `Вы (${seatName})`,
  defaultPlayerBot: (seatName) => `Бот ${seatName}`,
  defaultPlayerHuman: (seatName) => `Игрок ${seatName}`,
  defaultOnlinePlayer: 'Игрок',
  wsConnectError: 'Не удалось подключиться к игровому серверу.',
  connectingRoomStatus: 'Подключение к игровому серверу...',
  wakingServerTitle: 'Пробуждение сервера',
  wakingServerDesc: 'Бесплатный сервер может просыпаться до 45–60 секунд после простоя. Подождите немного — запрос повторится автоматически без дублирования комнаты.',
  logTemplates: {
    start: (actor) => `${actor} начинает матч!`,
    roll: (actor, dice) => `${actor}: выпало ${dice}`,
    roll_bonus: (actor, dice) => `${actor}: выпало ${dice} (+1 бросок!)`,
    skip_bonus: (actor) => `${actor}: нет ходов, но есть бонусный бросок!`,
    skip_pass: (actor, next) => `${actor}: нет ходов, ход переходит к ${next}.`,
    kick: (actor, target) => `${actor} сбивает фигуру ${target} в стойло!`,
    deploy: (actor) => `${actor} выводит фигуру из стойла.`,
    finish: (actor, slot) => `${actor} занимает финишную клетку ${slot}!`,
    move: (actor, steps) => `${actor} проходит ${steps} шагов.`,
    move_gate: (actor, steps) => `${actor} проходит ${steps} шагов к своему входу!`,
    win: (actor) => `${actor} заводит все 4 фигуры на финиш и побеждает!`,
  },
  recordsButton: 'Профиль',
  recordsModalTitle: 'Профиль, История и Рейтинг',
  recordsCloseAria: 'Закрыть окно профиля и рейтинга',
  recordsTabProfile: 'Профиль',
  recordsTabHistory: 'История',
  recordsTabLeaderboard: 'Рейтинг',
  recordsSignInGoogle: 'Войти через Google',
  recordsSignOut: 'Выйти',
  recordsGuestHint: 'Сохраняется локально. Войдите через Google для облачной синхронизации и рейтинга.',
  recordsCloudSynced: 'Синхронизировано',
  recordsSaveProfile: 'Сохранить',
  recordsSavedNotice: 'Сохранено!',
  recordsStatGames: 'Матчи',
  recordsStatWins: 'Победы',
  recordsStatWinRate: 'Винрейт',
  recordsStatKicks: 'Сбития',
  recordsHistoryEmpty: 'Пока нет сыгранных матчей. Завершите партию, чтобы увидеть её здесь!',
  recordsHistoryGuestNote: 'Показана локальная история на этом устройстве.',
  recordsWonBadge: 'Победа',
  recordsLostBadge: 'Поражение',
  recordsModeAi: 'Против ИИ',
  recordsModeLocal: 'На одном экране',
  recordsModeOnline: 'Онлайн',
  recordsDeleteMatch: 'Удалить запись',
  recordsLeaderboardEmpty: 'Таблица лидеров пока пуста.',
  recordsLeaderboardLoading: 'Загрузка...',
  recordsLeaderboardError: 'Не удалось загрузить рейтинг.',
  recordsRefresh: 'Обновить',
  recordsAuthPopupBlocked: 'Браузер заблокировал всплывающее окно Google. Разрешите pop-up и повторите попытку.',
  recordsAuthUnauthorizedDomain: 'Текущий домен не разрешён для входа через Google.',
  recordsAuthFailed: 'Не удалось выполнить вход через Google. Попробуйте ещё раз.',
};

const EN: Translations = {
  docTitle: 'Co Ca Ngua 3D — 12 Zodiac Toy Board Game',
  brandTitle: 'CỜ CÁ NGỰA',
  brandSubtitle: '12 Zodiacs · 3D Tabletop',
  rulesButton: 'Rules',
  muteOn: 'Unmute audio',
  muteOff: 'Mute audio',
  bootLoading: 'Preparing 3D tabletop...',
  bootReady: 'Board ready',
  bootEnter: 'Enter Board',
  bootImageAlt: 'Toy planet Earth and four colorful horse pieces floating in starry space',
  startPlaying: 'Start Playing',
  playWithFriends: 'Play With Friends',
  onlineComingSoon: 'Online · Coming soon',
  homeHint: 'Drag to orbit 3D board · Tap Sleepy Goat or press Space to start',
  backLabel: 'Back',
  modeTitle: 'Choose Game Mode',
  localSetupTitle: 'Pass & Play (Same Device)',
  onlineEntryTitle: 'Play Online With Friends',
  lobbyTitle: 'Online Room Lobby',
  modeVsAiTitle: 'Play vs AI',
  modeVsAiDesc: 'Challenge 3 AI opponents on the 3D board.',
  modeOnlineTitle: 'Play With Friends',
  modeOnlineDesc: 'Create a private room and share the invite link.',
  modeLocalTitle: 'Pass & Play',
  modeLocalDesc: '2–4 players take turns on a single device.',
  modeQuickTitle: 'Quick Match',
  modeQuickDesc: 'Jump straight into a classic 4-player board.',
  defaultDiceLabel: 'Dice Setup',
  twoDiceTrad: '2 Dice (Classic)',
  twoDiceShort: '2 Dice',
  oneDice: '1 Die',
  botDifficultyLabel: 'AI Difficulty',
  botCasual: 'Casual',
  botSmart: 'Smart',
  careerStats: (games, wins, kicks) =>
    `${games} matches · ${wins} wins · ${kicks} kicks`,
  ctrlHuman: 'Human',
  ctrlBot: 'Bot',
  ctrlOff: 'Off',
  needTwoTeams: 'Enable at least 2 teams to start the match.',
  enter3dBoard: 'Enter 3D Board',
  displayNameLabel: 'Your Display Name',
  displayNamePlaceholder: 'e.g. Alex',
  createRoom: 'Create Room',
  roomCodePlaceholder: 'Room code or invite link...',
  roomCodeAria: 'Enter room code or paste invite link',
  pasteRoomCode: 'Paste',
  pasteFailedHint: 'Tap the room code field and paste your invite link or code.',
  resumeSavedRoomBtn: (code) => `Rejoin Room ${code}`,
  joinRoom: 'Join',
  roomLookupFound: (players, openSeats) =>
    `Room open · ${players} joined · ${openSeats} seats available`,
  roomLookupPlaying: 'Match in progress — join as spectator or reconnect',
  roomLookupMissing: 'No room found with this code',
  inviteCodeLabel: 'Invite Code for Friends',
  copiedInvite: 'Invite Copied',
  copyInvite: 'Copy Invite Link',
  copyCodeOnly: 'Copy Code',
  copiedCodeOnly: 'Code Copied',
  shareInviteNative: 'Share',
  youTag: '(You)',
  hostTag: 'Host',
  statusReady: 'Ready',
  statusReconnecting: 'Reconnecting',
  statusBot: 'AI Bot',
  statusClosed: 'Closed',
  statusWaiting: 'Open Seat',
  chooseSeat: 'Claim',
  seatWaitShort: 'Open',
  seatBotShort: 'Bot',
  seatOffShort: 'Off',
  diceModeLabel: 'Dice Mode',
  startMatch: 'Start Match',
  waitingForHost: 'Waiting for the room host to start...',
  reconnectingBanner: 'Connection lost, reconnecting to room...',
  turnLabel: (turn) => `Turn ${turn}`,
  bonusRollBadge: '+1 Roll',
  inviteShort: 'Invite',
  copiedShort: 'Copied',
  roomInviteMobile: (code) => `Room ${code} · Invite`,
  playingStatus: 'Active',
  closedSeat: 'Off',
  resetCameraTitle: 'Reset Camera (R)',
  pauseTitle: 'Pause (P)',
  rollDiceBtn: 'Roll Dice',
  promptRollDice: 'Tap the 3D dice or press Roll Dice',
  promptChooseCell: 'Tap a glowing tile to move',
  promptPickHorse: (dice) => `Rolled ${dice} · Tap a glowing piece to move`,
  promptNoMoves: 'No legal moves left, passing turn...',
  promptBotThinking: (name) => `${name} is thinking...`,
  promptWaitingPlayer: (name) => `Waiting for ${name}...`,
  dieFilterTitle: (val) => `Move using die ${val} only`,
  matchLogButton: 'Log',
  matchLogTitle: 'Match Feed',
  chatButton: 'Chat',
  chatPlaceholder: 'Message friends...',
  chatSendAria: 'Send message',
  quickReactions: ['Nice move!', 'Go easy!', 'Back to stable!', 'Lucky roll!'],
  pauseModalTitle: 'Game Paused',
  pauseOnlineNote: 'Your online room connection remains active.',
  pauseLocalNote: 'All 3D piece positions are preserved.',
  resumeGame: 'Resume Game',
  restartGame: 'Restart Match',
  backToLobby: 'Back to Lobby',
  backToHome: 'Back to Home',
  victoryKicker: 'Mui Da Ngo · Champion Celebration',
  victoryWinner: (name) => `${name} Wins!`,
  victoryStatsTurns: (turns) => `${turns} turns`,
  victoryStatsKicks: (kicks) => `${kicks} kicks`,
  rankLabel: (rank) => `Rank #${rank}`,
  playAgain: 'Play Again',
  shareResult: 'Share Result',
  copiedResult: 'Result Copied',
  shareSummary: (name, colorName, turns, kicks) =>
    `Co Ca Ngua 3D Victory! ${name} (${colorName}) finished 1st in ${turns} turns with ${kicks} kicks.`,
  rulesModalTitle: 'Traditional Co Ca Ngua Rules',
  rulesCloseAria: 'Close rules guide',
  rulesAcknowledge: 'Got it, play now',
  rulesSections: [
    {
      title: '1. Deploying From Stable',
      body: 'Each player starts with 4 pieces in the stable. Roll a 1 or 6 to deploy onto your start tile (with 2 dice, rolling any double such as 2-2 or 3-3 also lets you deploy!).',
    },
    {
      title: '2. Bonus Rolls',
      body: 'In 2-dice mode: rolling doubles or a 1 & 6 pair grants 1 bonus roll (up to 2 consecutive times). In 1-die mode: rolling a 1 or 6 grants a bonus roll.',
    },
    {
      title: '3. No Jumping & Kicking',
      body: 'Pieces move clockwise and cannot jump over any other piece (yours or opponents). Landing directly on an opponent piece kicks it straight back to its stable!',
    },
    {
      title: '4. Entering & Climbing Home (1 → 6)',
      body: 'After completing a lap, you must land exactly on your Home Gate without overshooting. From the gate, roll 1–6 to enter that matching finish slot if unobstructed, then climb one slot at a time by rolling the next slot number.',
    },
    {
      title: '5. Winning Condition',
      body: 'The first player to park all 4 pieces in the top four finish slots (3, 4, 5, 6) wins the match!',
    },
  ],
  webglErrorTitle: 'WebGL 3D Not Supported',
  webglErrorDesc: 'Please enable hardware acceleration in your browser to view the 3D board.',
  horseAria: (seatName, num) => `${seatName} horse #${num}`,
  pieceAria: (charName, seatName, num) => `${charName} (${seatName}) #${num}`,
  characterSelectorTitle: 'Team Character Selector',
  characterPickerTitle: (seatLabel) => `Select Character · ${seatLabel}`,
  characterPickerHint: 'All 4 pieces of this color share the selected character',
  characterCloseAria: 'Close character selector',
  characterNames: {
    classic: 'Classic Horse',
    ty: 'Rat (Tý)',
    suu: 'Ox (Sửu)',
    dan: 'Tiger (Dần)',
    mao: 'Cat (Mão)',
    thin: 'Dragon (Thìn)',
    ty_snake: 'Snake (Tỵ)',
    ngo: 'Horse (Ngọ)',
    mui: 'Goat (Mùi)',
    than: 'Monkey (Thân)',
    dau: 'Rooster (Dậu)',
    tuat: 'Dog (Tuất)',
    hoi: 'Pig (Hợi)',
  },
  characterTaglines: {
    classic: 'Original',
    ty: 'Nimble',
    suu: 'Steadfast',
    dan: 'Fearless',
    mao: 'Graceful',
    thin: 'Majestic',
    ty_snake: 'Clever',
    ngo: 'Swift',
    mui: 'Gentle',
    than: 'Playful',
    dau: 'Radiant',
    tuat: 'Loyal',
    hoi: 'Prosperous',
  },
  seatNames: {
    0: 'Tangerine',
    1: 'Royal Purple',
    2: 'Coral Red',
    3: 'Mint Teal',
  },
  seatShortNames: {
    0: 'Orange',
    1: 'Purple',
    2: 'Coral',
    3: 'Mint',
  },
  defaultPlayerYou: (seatName) => `You (${seatName})`,
  defaultPlayerBot: (seatName) => `Bot ${seatName}`,
  defaultPlayerHuman: (seatName) => `Player ${seatName}`,
  defaultOnlinePlayer: 'Player',
  wsConnectError: 'Unable to connect to the game server.',
  connectingRoomStatus: 'Connecting to game server...',
  wakingServerTitle: 'Waking up server',
  wakingServerDesc: 'The free backend may take 45–60 seconds to wake after inactivity. Please wait — retries run automatically without creating duplicate rooms.',
  logTemplates: {
    start: (actor) => `${actor} opens the match!`,
    roll: (actor, dice) => `${actor} rolled ${dice}`,
    roll_bonus: (actor, dice) => `${actor} rolled ${dice} (+1 roll!)`,
    skip_bonus: (actor) => `${actor} has no moves, but keeps the bonus roll!`,
    skip_pass: (actor, next) => `${actor} has no moves, passing turn to ${next}.`,
    kick: (actor, target) => `${actor} kicked ${target}'s piece back to stable!`,
    deploy: (actor) => `${actor} deployed a piece from stable.`,
    finish: (actor, slot) => `${actor} climbed into finish slot #${slot}!`,
    move: (actor, steps) => `${actor} moved ${steps} steps.`,
    move_gate: (actor, steps) => `${actor} moved ${steps} steps to the Home Gate!`,
    win: (actor) => `${actor} parked all 4 pieces and won!`,
  },
  recordsButton: 'Profile & Ranks',
  recordsModalTitle: 'Profile, Match History & Leaderboard',
  recordsCloseAria: 'Close profile and leaderboard dialog',
  recordsTabProfile: 'Profile',
  recordsTabHistory: 'History',
  recordsTabLeaderboard: 'Leaderboard',
  recordsSignInGoogle: 'Sign in with Google',
  recordsSignOut: 'Sign Out',
  recordsGuestHint: 'Saved on this browser. Sign in with Google to sync match history and join the leaderboard.',
  recordsCloudSynced: 'Cloud Synced',
  recordsSaveProfile: 'Save Profile',
  recordsSavedNotice: 'Saved!',
  recordsStatGames: 'Matches',
  recordsStatWins: 'Wins',
  recordsStatWinRate: 'Win Rate',
  recordsStatKicks: 'Kicks',
  recordsHistoryEmpty: 'No completed matches recorded yet. Finish a game to see it here!',
  recordsHistoryGuestNote: 'Showing local match history on this device.',
  recordsWonBadge: 'Victory',
  recordsLostBadge: 'Played',
  recordsModeAi: 'vs AI',
  recordsModeLocal: 'Pass & Play',
  recordsModeOnline: 'Online',
  recordsDeleteMatch: 'Remove entry',
  recordsLeaderboardEmpty: 'No ranked players yet. Be the first on the board!',
  recordsLeaderboardLoading: 'Loading...',
  recordsLeaderboardError: 'Unable to load leaderboard right now.',
  recordsRefresh: 'Refresh',
  recordsAuthPopupBlocked: 'Your browser blocked the Google sign-in popup. Please allow popups and try again.',
  recordsAuthUnauthorizedDomain: 'This domain is not authorized for Google sign-in yet.',
  recordsAuthFailed: 'Google sign-in could not be completed. Please try again.',
};

export const I18N: Record<Lang, Translations> = {
  vn: VN,
  ru: RU,
  en: EN,
};

export function formatGameLog(lang: Lang, entry: GameLogEntry): string {
  const tpl = I18N[lang].logTemplates;
  const actor = entry.actorName ?? '';
  switch (entry.eventKey) {
    case 'start':
      return tpl.start(actor);
    case 'roll':
      return tpl.roll(actor, entry.diceLabel ?? '');
    case 'roll_bonus':
      return tpl.roll_bonus(actor, entry.diceLabel ?? '');
    case 'skip_bonus':
      return tpl.skip_bonus(actor);
    case 'skip_pass':
      return tpl.skip_pass(actor, entry.nextName ?? '');
    case 'kick':
      return tpl.kick(actor, entry.targetName ?? '');
    case 'deploy':
      return tpl.deploy(actor);
    case 'finish':
      return tpl.finish(actor, entry.slot ?? 1);
    case 'move':
      return tpl.move(actor, entry.steps ?? 0);
    case 'move_gate':
      return tpl.move_gate(actor, entry.steps ?? 0);
    case 'win':
      return tpl.win(actor);
    default:
      return entry.message;
  }
}

export function createLocalizedPlayers(
  lang: Lang,
  characters: Record<SeatIndex, CharacterId> = DEFAULT_SEAT_CHARACTERS,
  customHumanName?: string,
  botDifficulty: BotDifficulty = 'smart'
) {
  const t = I18N[lang];
  const humanName =
    customHumanName && customHumanName.trim()
      ? customHumanName.trim()
      : t.defaultPlayerYou(t.seatNames[3]);
  return {
    3: { seat: 3 as SeatIndex, name: humanName, control: 'human' as SeatControl, character: characters[3], botDifficulty },
    0: { seat: 0 as SeatIndex, name: t.defaultPlayerBot(t.seatNames[0]), control: 'bot' as SeatControl, character: characters[0], botDifficulty },
    1: { seat: 1 as SeatIndex, name: t.defaultPlayerBot(t.seatNames[1]), control: 'bot' as SeatControl, character: characters[1], botDifficulty },
    2: { seat: 2 as SeatIndex, name: t.defaultPlayerBot(t.seatNames[2]), control: 'bot' as SeatControl, character: characters[2], botDifficulty },
  };
}

export function getDiceModeLabel(lang: Lang, mode: DiceMode): string {
  const t = I18N[lang];
  return mode === 'two' ? t.twoDiceTrad : t.oneDice;
}
