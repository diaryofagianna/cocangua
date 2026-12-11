import type { SeatIndex } from './game/boardGeometry.ts';
import type { CharacterId } from './game/characters.ts';
import { DEFAULT_SEAT_CHARACTERS } from './game/characters.ts';
import type { DiceMode, SeatControl } from './game/rules.ts';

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
  startPlaying: string;
  playWithFriends: string;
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
  joinRoom: string;
  inviteCodeLabel: string;
  copiedInvite: string;
  copyInvite: string;
  youTag: string;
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
  turnLabel: (turn: number) => string;
  bonusRollBadge: string;
  inviteShort: string;
  copiedShort: string;
  roomInviteMobile: (code: string) => string;
  playingStatus: string;
  closedSeat: string;
  resetCameraTitle: string;
  pauseTitle: string;
  promptRollDice: string;
  promptChooseCell: string;
  promptPickHorse: (dice: string) => string;
  promptNoMoves: string;
  promptBotThinking: (name: string) => string;
  promptWaitingPlayer: (name: string) => string;
  dieFilterTitle: (val: number) => string;
  chatButton: string;
  chatPlaceholder: string;
  chatSendAria: string;
  quickReactions: string[];
  pauseModalTitle: string;
  pauseOnlineNote: string;
  pauseLocalNote: string;
  resumeGame: string;
  restartGame: string;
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
}

const VN: Translations = {
  docTitle: 'Cờ Cá Ngựa 3D — 12 Con Giáp',
  brandTitle: 'CỜ CÁ NGỰA',
  brandSubtitle: '12 Con Giáp · Bàn cờ 3D',
  rulesButton: 'Luật chơi',
  muteOn: 'Bật âm thanh',
  muteOff: 'Tắt âm thanh',
  startPlaying: 'Bắt đầu chơi',
  playWithFriends: 'Chơi cùng bạn bè',
  homeHint: 'Kéo để xoay bàn cờ 3D · Chạm Dê Ngủ hoặc nhấn Space để vào bàn',
  backLabel: 'Quay lại',
  modeTitle: 'Chọn chế độ chơi',
  localSetupTitle: 'Chơi chung một thiết bị',
  onlineEntryTitle: 'Chơi cùng bạn bè Online',
  lobbyTitle: 'Phòng chờ trực tuyến',
  modeVsAiTitle: 'Chơi với máy',
  modeVsAiDesc: 'Một người đấu cùng 3 đối thủ AI thông minh.',
  modeOnlineTitle: 'Chơi cùng bạn',
  modeOnlineDesc: 'Tạo phòng riêng và gửi mã mời qua trình duyệt.',
  modeLocalTitle: 'Chơi chung thiết bị',
  modeLocalDesc: '2–4 người chơi thay phiên ngay trên cùng một máy.',
  modeQuickTitle: 'Chơi nhanh',
  modeQuickDesc: 'Vào ngay bàn đấu 4 ngựa chuẩn truyền thống.',
  defaultDiceLabel: 'Thiết lập xúc xắc mặc định',
  twoDiceTrad: '2 Xúc xắc (Truyền thống)',
  twoDiceShort: '2 Xúc xắc',
  oneDice: '1 Xúc xắc',
  ctrlHuman: 'Người',
  ctrlBot: 'Máy',
  ctrlOff: 'Tắt',
  needTwoTeams: 'Cần bật ít nhất 2 đội để bắt đầu ván đấu.',
  enter3dBoard: 'Vào bàn cờ 3D',
  displayNameLabel: 'Tên hiển thị của bạn',
  displayNamePlaceholder: 'Ví dụ: Minh Anh',
  createRoom: 'Tạo phòng mới',
  roomCodePlaceholder: 'Mã phòng...',
  roomCodeAria: 'Nhập mã phòng',
  joinRoom: 'Vào phòng',
  inviteCodeLabel: 'Mã phòng mời bạn bè',
  copiedInvite: 'Đã chép link mời',
  copyInvite: 'Sao chép link mời',
  youTag: '(Bạn)',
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
  turnLabel: (turn) => `Lượt ${turn}`,
  bonusRollBadge: '+1 Lượt',
  inviteShort: 'Mời bạn',
  copiedShort: 'Đã chép',
  roomInviteMobile: (code) => `Phòng ${code} · Mời bạn`,
  playingStatus: 'Đang đi',
  closedSeat: 'Đóng',
  resetCameraTitle: 'Đặt lại góc nhìn (R)',
  pauseTitle: 'Tạm dừng (P)',
  promptRollDice: 'Chạm thẳng vào xúc xắc giữa bàn để tung',
  promptChooseCell: 'Chạm ô sáng để đi quân',
  promptPickHorse: (dice) => `Đã tung ${dice} · Chạm ngựa sáng để đi`,
  promptNoMoves: 'Hết nước đi hợp lệ, đang chuyển lượt...',
  promptBotThinking: (name) => `${name} đang đi quân...`,
  promptWaitingPlayer: (name) => `Đang chờ ${name}...`,
  dieFilterTitle: (val) => `Chỉ đi bằng xúc xắc ${val}`,
  chatButton: 'Trò chuyện',
  chatPlaceholder: 'Nhắn với bạn bè...',
  chatSendAria: 'Gửi tin nhắn',
  quickReactions: ['Hay quá!', 'Xin nhẹ tay!', 'Đá bay chuồng!', 'Hên xì!'],
  pauseModalTitle: 'Tạm dừng ván cờ',
  pauseOnlineNote: 'Phòng chơi trực tuyến vẫn đang mở kết nối.',
  pauseLocalNote: 'Vị trí các quân ngựa 3D vẫn được giữ nguyên.',
  resumeGame: 'Tiếp tục chơi',
  restartGame: 'Chơi lại từ đầu',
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
      body: 'Mỗi người có 4 chiến mã trong chuồng. Để đưa một ngựa ra ô xuất phát, bạn cần tung được mặt 1 hoặc 6 (ở chế độ 2 xúc xắc, tung được Bộ đôi như 2-2, 3-3... cũng được ra quân!).',
    },
    {
      title: '2. Thưởng thêm lượt',
      body: 'Ở chế độ 2 xúc xắc: tung được Bộ đôi hoặc cặp 1 & 6 sẽ được thưởng thêm 1 lượt tung (tối đa 2 lần liên tiếp). Ở chế độ 1 xúc xắc: tung được 1 hoặc 6 sẽ có thêm lượt.',
    },
    {
      title: '3. Cấm nhảy cóc & Đá ngựa',
      body: 'Chiến mã di chuyển theo chiều kim đồng hồ và không được nhảy qua đầu ngựa khác (kể cả ngựa mình hay đối thủ). Nếu dừng lại đúng ô có ngựa đối thủ, bạn sẽ Đá ngựa đối thủ bay thẳng về chuồng!',
    },
    {
      title: '4. Về cửa chuồng & Lên chuồng (1 → 6)',
      body: 'Sau một vòng bàn cờ, ngựa phải dừng vừa khít tại ô Cửa chuồng của mình (không được đi lố). Từ cửa chuồng, tung số nào thì ngựa vào thẳng ô số đó từ 1 đến 6 (miễn không vướng ngựa mình). Khi đã vào chuồng, ngựa tiến từng nấc bằng đúng số kế tiếp.',
    },
    {
      title: '5. Điều kiện thắng',
      body: 'Ai đưa đủ cả 4 ngựa xếp đầy vào 4 ô cao nhất trong chuồng (3, 4, 5, 6) trước sẽ giành chiến thắng!',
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
};

const RU: Translations = {
  docTitle: 'Конные скачки 3D — 12 знаков зодиака',
  brandTitle: 'CỜ CÁ NGỰA',
  brandSubtitle: '12 знаков · 3D-доска',
  rulesButton: 'Правила',
  muteOn: 'Включить звук',
  muteOff: 'Выключить звук',
  startPlaying: 'Начать игру',
  playWithFriends: 'Играть с друзьями',
  homeHint: 'Тяните, чтобы вращать 3D-доску · Коснитесь козочки или нажмите Space',
  backLabel: 'Назад',
  modeTitle: 'Выбор режима',
  localSetupTitle: 'На одном устройстве',
  onlineEntryTitle: 'Сетевая игра с друзьями',
  lobbyTitle: 'Комната ожидания',
  modeVsAiTitle: 'Против ИИ',
  modeVsAiDesc: 'Одиночный матч против 3 умных ботов.',
  modeOnlineTitle: 'Онлайн с друзьями',
  modeOnlineDesc: 'Создайте комнату и отправьте код друзьям.',
  modeLocalTitle: 'На одном экране',
  modeLocalDesc: '2–4 игрока ходят по очереди на одном устройстве.',
  modeQuickTitle: 'Быстрая игра',
  modeQuickDesc: 'Мгновенный старт классической партии на 4 команды.',
  defaultDiceLabel: 'Режим кубиков по умолчанию',
  twoDiceTrad: '2 кубика (Классика)',
  twoDiceShort: '2 кубика',
  oneDice: '1 кубик',
  ctrlHuman: 'Игрок',
  ctrlBot: 'Бот',
  ctrlOff: 'Выкл',
  needTwoTeams: 'Включите минимум 2 команды для начала игры.',
  enter3dBoard: 'На 3D-доску',
  displayNameLabel: 'Ваше имя',
  displayNamePlaceholder: 'Например: Анна',
  createRoom: 'Создать комнату',
  roomCodePlaceholder: 'Код...',
  roomCodeAria: 'Введите код комнаты',
  joinRoom: 'Войти',
  inviteCodeLabel: 'Код комнаты для друзей',
  copiedInvite: 'Ссылка скопирована',
  copyInvite: 'Копировать ссылку',
  youTag: '(Вы)',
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
  turnLabel: (turn) => `Ход ${turn}`,
  bonusRollBadge: '+1 бросок',
  inviteShort: 'Пригласить',
  copiedShort: 'Скопировано',
  roomInviteMobile: (code) => `Комната ${code} · Пригласить`,
  playingStatus: 'Ходит',
  closedSeat: 'Выкл',
  resetCameraTitle: 'Сбросить камеру (R)',
  pauseTitle: 'Пауза (P)',
  promptRollDice: 'Нажмите на кубики в центре доски, чтобы бросить',
  promptChooseCell: 'Нажмите на подсвеченную клетку для хода',
  promptPickHorse: (dice) => `Выпало ${dice} · Выберите подсвеченного коня`,
  promptNoMoves: 'Нет доступных ходов, передача хода...',
  promptBotThinking: (name) => `${name} делает ход...`,
  promptWaitingPlayer: (name) => `Ожидание хода: ${name}...`,
  dieFilterTitle: (val) => `Ходить только кубиком ${val}`,
  chatButton: 'Чат',
  chatPlaceholder: 'Сообщение друзьям...',
  chatSendAria: 'Отправить сообщение',
  quickReactions: ['Отлично!', 'Полегче!', 'Сбил в стойло!', 'Удача!'],
  pauseModalTitle: 'Игра на паузе',
  pauseOnlineNote: 'Сетевая комната остаётся активной.',
  pauseLocalNote: 'Позиции всех 3D-фигур сохранены.',
  resumeGame: 'Продолжить',
  restartGame: 'Начать заново',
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
      body: 'У каждого игрока 4 коня в стойле. Чтобы вывести коня на старт, нужно выбросить 1 или 6 (в режиме 2 кубиков также подходит любой дубль: 2-2, 3-3 и т.д.).',
    },
    {
      title: '2. Бонусный бросок',
      body: 'С 2 кубиками: дубль или комбинация 1 и 6 дают ещё один бросок (до 2 раз подряд). С 1 кубиком: 1 или 6 дают дополнительный ход.',
    },
    {
      title: '3. Запрет перепрыгивания и Сбивание',
      body: 'Кони движутся по часовой стрелке и не могут перепрыгивать через других коней (своих или чужих). Остановка точно на клетке соперника сбивает его коня обратно в стойло!',
    },
    {
      title: '4. Вход на финишную лестницу (1 → 6)',
      body: 'Пройдя круг, нужно остановиться ровно у своего входа (перешагивать нельзя). От входа выпавшее число отправляет коня на клетку 1–6 (если путь свободен). Внутри финиша конь поднимается на следующую ступень только точным числом.',
    },
    {
      title: '5. Условие победы',
      body: 'Побеждает тот, кто первым расставит всех 4 коней на верхние финишные клетки (3, 4, 5, 6)!',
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
};

const EN: Translations = {
  docTitle: 'Co Ca Ngua 3D — 12 Zodiac Toy Board Game',
  brandTitle: 'CỜ CÁ NGỰA',
  brandSubtitle: '12 Zodiacs · 3D Tabletop',
  rulesButton: 'Rules',
  muteOn: 'Unmute audio',
  muteOff: 'Mute audio',
  startPlaying: 'Start Playing',
  playWithFriends: 'Play With Friends',
  homeHint: 'Drag to orbit 3D board · Tap Sleepy Goat or press Space to start',
  backLabel: 'Back',
  modeTitle: 'Choose Game Mode',
  localSetupTitle: 'Pass & Play (Same Device)',
  onlineEntryTitle: 'Play Online With Friends',
  lobbyTitle: 'Online Room Lobby',
  modeVsAiTitle: 'Play vs AI',
  modeVsAiDesc: 'Challenge 3 smart AI opponents on the 3D board.',
  modeOnlineTitle: 'Play With Friends',
  modeOnlineDesc: 'Create a private room and share the invite link.',
  modeLocalTitle: 'Pass & Play',
  modeLocalDesc: '2–4 players take turns on a single device.',
  modeQuickTitle: 'Quick Match',
  modeQuickDesc: 'Jump straight into a classic 4-player board.',
  defaultDiceLabel: 'Default Dice Setup',
  twoDiceTrad: '2 Dice (Classic)',
  twoDiceShort: '2 Dice',
  oneDice: '1 Die',
  ctrlHuman: 'Human',
  ctrlBot: 'Bot',
  ctrlOff: 'Off',
  needTwoTeams: 'Enable at least 2 teams to start the match.',
  enter3dBoard: 'Enter 3D Board',
  displayNameLabel: 'Your Display Name',
  displayNamePlaceholder: 'e.g. Alex',
  createRoom: 'Create Room',
  roomCodePlaceholder: 'Room code...',
  roomCodeAria: 'Enter room code',
  joinRoom: 'Join',
  inviteCodeLabel: 'Invite Code for Friends',
  copiedInvite: 'Invite Copied',
  copyInvite: 'Copy Invite Link',
  youTag: '(You)',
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
  turnLabel: (turn) => `Turn ${turn}`,
  bonusRollBadge: '+1 Roll',
  inviteShort: 'Invite',
  copiedShort: 'Copied',
  roomInviteMobile: (code) => `Room ${code} · Invite`,
  playingStatus: 'Active',
  closedSeat: 'Off',
  resetCameraTitle: 'Reset Camera (R)',
  pauseTitle: 'Pause (P)',
  promptRollDice: 'Tap the 3D dice in the center to roll',
  promptChooseCell: 'Tap a glowing tile to move',
  promptPickHorse: (dice) => `Rolled ${dice} · Tap a glowing horse to move`,
  promptNoMoves: 'No legal moves left, passing turn...',
  promptBotThinking: (name) => `${name} is thinking...`,
  promptWaitingPlayer: (name) => `Waiting for ${name}...`,
  dieFilterTitle: (val) => `Move using die ${val} only`,
  chatButton: 'Chat',
  chatPlaceholder: 'Message friends...',
  chatSendAria: 'Send message',
  quickReactions: ['Nice move!', 'Go easy!', 'Back to stable!', 'Lucky roll!'],
  pauseModalTitle: 'Game Paused',
  pauseOnlineNote: 'Your online room connection remains active.',
  pauseLocalNote: 'All 3D piece positions are preserved.',
  resumeGame: 'Resume Game',
  restartGame: 'Restart Match',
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
      body: 'Each player starts with 4 horses in the stable. Roll a 1 or 6 to deploy a horse onto your start tile (with 2 dice, rolling any double such as 2-2 or 3-3 also lets you deploy!).',
    },
    {
      title: '2. Bonus Rolls',
      body: 'In 2-dice mode: rolling doubles or a 1 & 6 pair grants 1 bonus roll (up to 2 consecutive times). In 1-die mode: rolling a 1 or 6 grants a bonus roll.',
    },
    {
      title: '3. No Jumping & Kicking',
      body: 'Horses move clockwise and cannot jump over any other horse (yours or opponents). Landing directly on an opponent horse kicks it straight back to its stable!',
    },
    {
      title: '4. Entering & Climbing Home (1 → 6)',
      body: 'After completing a lap, you must land exactly on your Home Gate without overshooting. From the gate, roll 1–6 to enter that matching finish slot if unobstructed, then climb one slot at a time by rolling the next slot number.',
    },
    {
      title: '5. Winning Condition',
      body: 'The first player to park all 4 horses in the top four finish slots (3, 4, 5, 6) wins the match!',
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
};

export const I18N: Record<Lang, Translations> = {
  vn: VN,
  ru: RU,
  en: EN,
};

export function createLocalizedPlayers(
  lang: Lang,
  characters: Record<SeatIndex, CharacterId> = DEFAULT_SEAT_CHARACTERS
) {
  const t = I18N[lang];
  return {
    3: { seat: 3 as SeatIndex, name: t.defaultPlayerYou(t.seatNames[3]), control: 'human' as SeatControl, character: characters[3] },
    0: { seat: 0 as SeatIndex, name: t.defaultPlayerBot(t.seatNames[0]), control: 'bot' as SeatControl, character: characters[0] },
    1: { seat: 1 as SeatIndex, name: t.defaultPlayerBot(t.seatNames[1]), control: 'bot' as SeatControl, character: characters[1] },
    2: { seat: 2 as SeatIndex, name: t.defaultPlayerBot(t.seatNames[2]), control: 'bot' as SeatControl, character: characters[2] },
  };
}

export function getDiceModeLabel(lang: Lang, mode: DiceMode): string {
  const t = I18N[lang];
  return mode === 'two' ? t.twoDiceTrad : t.oneDice;
}
