import type { CarryItem } from '../engine/types';

export type Lang = 'en' | 'zh';

/** Short, 1–2 word context verbs shown on the nearby action pill. */
export type VerbKey =
  | 'hold'
  | 'release'
  | 'light'
  | 'keys'
  | 'hang'
  | 'slippers'
  | 'pull'
  | 'sit'
  | 'pet'
  | 'return'
  | 'enter'
  | 'exit'
  | 'catch'
  | 'makeRoom'
  | 'crosswalk'
  | 'brushSnow'
  | 'umbrella'
  | 'wave';

export type DialogId = 'greet' | 'ack' | 'dinner' | 'thanks';

export interface DialogLine {
  speaker: string;
  text: string;
  translation?: string;
}

/** v0.8 strings: title, menus, settings, hints and verbs. */
export interface CoreStrings {
  title: string;
  framing: string;
  start: string;
  close: string;
  /** Accessible name of the asset-loading indicator on the title screen. */
  loading: string;

  // HUD
  pauseAria: string;
  soundMuteAria: string;
  soundUnmuteAria: string;
  captionsOnAria: string;
  captionsOffAria: string;
  snapAria: string;
  snapSaved: string;
  snapBtn: string;
  langToggleLabel: string;
  langToggleAria: string;

  // Pause / menu
  pauseTitle: string;
  resume: string;
  replay: string;
  restart: string;
  language: string;
  langEn: string;
  langZh: string;
  captions: string;
  reducedMotion: string;
  doorControl: string;
  doorHold: string;
  doorToggle: string;
  sound: string;
  mute: string;
  unmute: string;
  on: string;
  off: string;
  messageFromHome: string;
  pauseKeys: string;
  reducedMotionOn: string;
  reducedMotionOff: string;

  journeyProgress: (step: number) => string;

  // Opening family message (also stored in Pause menu)
  speakerFamily: string;
  speakerNeighbor: string;
  familyMessage: string;

  // Context verbs
  verbs: Record<VerbKey, string>;
  actionPillAria: (verb: string, holdable: boolean, toggleMode: boolean) => string;

  // Gentle, only-when-needed hints
  hintMove: string;
  hintHoldDoor: string;
  hintToggleDoor: string;
  hintWaitSignal: string;
  hintAction: string;
  // Touch / coarse-pointer variants (no keyboard mentions)
  hintMoveTouch: string;
  hintHoldDoorTouch: string;
  hintToggleDoorTouch: string;
  hintActionTouch: string;

  // Quiet captions
  catDiscovery: string;
  neighborNod: string;
  walkSignalWait: string;
  walkSignalGo: string;

  dedicationLine1: string;
  dedicationLine2: string;

  // Multiplayer companion & registration
  mpStartCta: string;
  mpRegisterTitle: string;
  mpRegisterSubtitle: string;
  mpNameLabel: string;
  mpNamePlaceholder: string;
  mpCoatLabel: string;
  mpScarfLabel: string;
  mpHatLabel: string;
  mpCarryLabel: string;
  mpWishLabel: string;
  mpRoomLabel: string;
  mpRoomPlaceholder: string;
  mpJoinBtn: string;
  mpBackBtn: string;
  mpEditAvatar: string;
  mpHatNames: Record<'none' | 'beanie' | 'santa' | 'earmuffs', string>;
  /** Plain, warm names for every Carry tile (tooltip + accessible name). */
  mpCarryNames: Record<CarryItem, string>;
  mpWishes: Record<'safe_home' | 'warm_noodles' | 'walk_together' | 'cold_night', string>;
  mpEmotes: Record<'nod' | 'wave' | 'cold' | 'safe', string>;
  mpEmoteLabels: Record<'nod' | 'wave' | 'cold' | 'safe', string>;
  mpUmbrellaToggle: string;
  mpRoomBadge: (code: string, count: number, local: boolean) => string;
  mpCopyInvite: string;
  mpInviteCopied: string;
  /** Gentle tooltip for the title-screen walkers pill (never a score). */
  mpLedgerTitleLabel: string;
  mpLedgerTitleCount: (total: number) => string;
  mpLedgerFooter: (total: number, companions: string[]) => string;
  mpWalkAgain: string;
  mpEvents: {
    joined: (name: string) => string;
    mandarin: (name: string) => string;
    madeRoom: (name: string) => string;
    crosswalk: (name: string) => string;
    brushSnow: (name: string) => string;
    hat: (name: string) => string;
    doorHeld: (name: string) => string;
    waveGoodbye: (name: string) => string;
    umbrellaShelter: string;
  };
}

/**
 * Legacy v0.7 keys kept so older callers keep compiling during the v0.8
 * engine migration. New code should not depend on these.
 */
export interface LegacyStrings {
  speakerFamilyPhone: string;
  phoneMessage: string;
  speakerHomeWelcome: string;
  homeWelcome: string;
  homeGreetLine1: string;
  homeGreetLine2: string;
  homeGreetLine3: string;
  doorGreetNote: string;
  speakerSanta: string;
  santaThanks: string;
  santaSwarmLine: string;
  hintServeBowl: string;
  hintServeBowlSelected: string;
  hintCrosswalk: string;
  hintMandarins: string;
  hintMandarinsSelected: string;
  hintSubwaySeat: string;
  hintSantaHat: string;
  hintSantaHatSelected: string;
  hintChair: string;
  hintChairSelected: string;
  a11yBowl: string;
  a11yServingCounter: string;
  a11yCrosswalkButton: string;
  a11yBodegaCat: string;
  a11yMandarin1: string;
  a11yMandarin2: string;
  a11yPaperBag: string;
  a11ySubwayDisplay: string;
  a11yPassenger: string;
  a11ySantaHat: string;
  a11ySantaOwner: string;
  a11yChair: string;
  a11yChairSpot: string;
  a11yBooks: string;
  a11yPizzaRat: string;
  a11yPigeon: string;
  a11yAnthora: string;
  a11yFridgeArt: string;
  a11yStreetLamp: string;
  a11ySubwayRats: string;
  a11yGuardCat: string;
  subwayDisplayWait: string;
  subwayDisplayArriving: string;
  guardCatDiscovery: string;
  subwayDisplayDiscovery: string;
  booksDiscovery: string;
  pizzaRatDiscovery: string;
  pigeonDiscovery: string;
  anthoraDiscovery: string;
  fridgeArtDiscovery: string;
  streetLampDiscovery: string;
}

export type LocalizedStrings = CoreStrings & LegacyStrings;

/** Spoken lines: Chinese line on the plaque with the English subtitle beneath. */
export const DIALOG = {
  greet: { zh: '回来啦。', en: 'You’re home.' },
  ack: { zh: '嗯。', en: 'Mm.' },
  dinner: { zh: '趁热吃。', en: 'Eat while it’s hot.' },
  thanks: { zh: '谢谢。', en: 'Thanks.' },
} as const;

export function dialogLine(id: DialogId, lang: Lang): DialogLine {
  const s = STRINGS[lang];
  const line = DIALOG[id];
  // Every spoken line uses the same plaque: Chinese on top, English beneath.
  const speaker = id === 'thanks' ? s.speakerNeighbor : id === 'ack' ? '' : s.speakerFamily;
  return { speaker, text: line.zh, translation: line.en };
}

export const STRINGS: Record<Lang, LocalizedStrings> = {
  en: {
    title: 'The Way Home',
    framing: 'An imagined homecoming, dedicated to Jacky Liang.',
    start: 'Start',
    close: 'Close',
    loading: 'Loading',

    pauseAria: 'Pause',
    soundMuteAria: 'Mute sound',
    soundUnmuteAria: 'Unmute sound',
    captionsOnAria: 'Captions on',
    captionsOffAria: 'Captions off',
    snapAria: 'Save clean scene photo (P)',
    snapSaved: 'Saved',
    snapBtn: 'Save photo',
    langToggleLabel: '中文',
    langToggleAria: 'Switch language to Simplified Chinese',

    pauseTitle: 'Paused',
    resume: 'Resume',
    replay: 'Replay',
    restart: 'Replay',
    language: 'Language',
    langEn: 'EN',
    langZh: '简体中文',
    captions: 'Captions',
    reducedMotion: 'Reduced Motion',
    doorControl: 'Door Control',
    doorHold: 'Hold to keep open',
    doorToggle: 'Tap to toggle',
    sound: 'Sound',
    mute: 'Mute',
    unmute: 'Unmute',
    on: 'On',
    off: 'Off',
    messageFromHome: 'Message from home',
    pauseKeys: 'Move: Arrows / WASD or tap · Action: E / Space · Pause: Esc',
    reducedMotionOn: 'Reduced Motion: On',
    reducedMotionOff: 'Reduced Motion: Off',

    journeyProgress: (step: number) => {
      const names = ['Subway', 'Street', 'The Block', 'Building', 'Home'];
      const i = Math.max(0, Math.min(4, step));
      return `Scene ${i + 1} of 5: ${names[i]}`;
    },

    speakerFamily: 'Family',
    speakerNeighbor: 'Neighbor',
    familyMessage: 'We saved you a bowl.',

    verbs: {
      hold: 'Hold',
      release: 'Release',
      light: 'Light',
      keys: 'Keys',
      hang: 'Hang',
      slippers: 'Slippers',
      pull: 'Pull',
      sit: 'Sit',
      pet: 'Pet',
      return: 'Return',
      enter: 'Enter',
      exit: 'Exit',
      catch: 'Catch',
      makeRoom: 'Room',
      crosswalk: 'Walk',
      brushSnow: 'Brush',
      umbrella: 'Umbrella',
      wave: 'Wave',
    },
    actionPillAria: (verb, holdable, toggleMode) =>
      holdable
        ? toggleMode
          ? `${verb} (press to toggle, or E / Space)`
          : `${verb} (press and hold, or hold E / Space)`
        : `${verb} (press, or E / Space)`,

    hintMove: 'Arrows / WASD or tap to walk',
    hintHoldDoor: 'Hold E / Space to keep the door open',
    hintToggleDoor: 'Press E / Space to hold the door, again to let go',
    hintWaitSignal: 'Wait for the walk signal',
    hintAction: 'E / Space',
    hintMoveTouch: 'Tap where you want to walk',
    hintHoldDoorTouch: 'Press and hold Hold to keep the door open',
    hintToggleDoorTouch: 'Tap Hold to open the door, tap again to let go',
    hintActionTouch: 'Tap the button',

    catDiscovery: 'The bodega cat leans into his hand and purrs.',
    neighborNod: 'The neighbor nods.',
    walkSignalWait: 'WAIT',
    walkSignalGo: 'WALK',

    dedicationLine1: '面煮好了，平安回家',
    dedicationLine2: 'noodles ready, come home safe',

    mpStartCta: 'Walk',
    mpRegisterTitle: 'Choose Companion',
    mpRegisterSubtitle: '',
    mpNameLabel: 'Name',
    mpNamePlaceholder: 'Name',
    mpCoatLabel: 'Color',
    mpScarfLabel: 'Scarf',
    mpHatLabel: 'Hat',
    mpCarryLabel: 'Carry item',
    mpWishLabel: 'Wish',
    mpRoomLabel: 'Room',
    mpRoomPlaceholder: 'Room #',
    mpJoinBtn: 'Walk',
    mpBackBtn: 'Back',
    mpEditAvatar: 'Edit Neighbor',
    mpHatNames: { none: 'None', beanie: 'Beanie', santa: 'Santa hat', earmuffs: 'Earmuffs' },
    mpCarryNames: {
      none: 'Hands free',
      umbrella: 'Umbrella',
      coffee: 'NYC coffee',
      lantern: 'Paper lantern',
      pizza: 'Pizza slice',
      mandarin: 'Mandarin',
      sparkler: 'Sparkler',
      boba: 'Boba milk tea',
      chrysanthemum: 'White chrysanthemum',
      zongzi: 'Warm zongzi',
    },
    mpWishes: {
      safe_home: 'May everyone make it home safely.',
      warm_noodles: 'A warm bowl waiting at home.',
      walk_together: 'Walking a stretch together.',
      cold_night: 'Warmth on a cold winter night.',
    },
    mpEmotes: {
      nod: 'nods',
      wave: 'waves',
      cold: 'Cold night.',
      safe: 'Safe home.',
    },
    mpEmoteLabels: {
      nod: 'Nod',
      wave: 'Wave',
      cold: 'Cold night',
      safe: 'Safe home',
    },
    mpUmbrellaToggle: 'Umbrella',
    mpRoomBadge: (code, count, local) =>
      local ? `Local walk · ${count} walking` : `Room ${code} · ${count} walking`,
    mpCopyInvite: 'Copy invite link',
    mpInviteCopied: 'Invite link copied',
    mpLedgerTitleLabel: 'Neighbors who walked together',
    mpLedgerTitleCount: (total) => `${total.toLocaleString()} neighbors walked together toward home`,
    mpLedgerFooter: (total, companions) =>
      companions.length > 0
        ? `Walked home together: ${companions.join(', ')}`
        : `${total.toLocaleString()} neighbors walked together toward home`,
    mpWalkAgain: 'Walk Again',
    mpEvents: {
      joined: (name) => `${name} joined the walk.`,
      mandarin: (name) => `${name} caught the rolled mandarin and tucked it back into Jacky’s bag.`,
      madeRoom: (name) => `${name} opened a clear path past the suitcase.`,
      crosswalk: (name) => `${name} pressed the crosswalk button ahead of Jacky.`,
      brushSnow: (name) => `${name} brushed the snow off Jacky’s shoulders.`,
      hat: (name) => `${name} returned the fallen Santa hat.`,
      doorHeld: (name) => `${name} held the front door open for Jacky.`,
      waveGoodbye: (name) => `${name} waved goodbye at the stoop.`,
      umbrellaShelter: 'Walking side-by-side under the umbrella.',
    },

    // Legacy
    speakerFamilyPhone: 'Family',
    phoneMessage: 'We saved you a bowl.',
    speakerHomeWelcome: 'Home',
    homeWelcome: 'You’re home.',
    homeGreetLine1: 'You’re home.',
    homeGreetLine2: 'Mm.',
    homeGreetLine3: 'Eat while it’s hot.',
    doorGreetNote: 'The door opens before he finds his keys.',
    speakerSanta: 'Neighbor',
    santaThanks: 'Thanks.',
    santaSwarmLine: 'Thanks.',
    hintServeBowl: 'Drag the bowl to the serving counter.',
    hintServeBowlSelected: 'Now select the serving counter.',
    hintCrosswalk: 'Wait for the walk signal',
    hintMandarins: 'Return both mandarins to the paper bag.',
    hintMandarinsSelected: 'Select the open paper bag.',
    hintSubwaySeat: 'Tap the seated passenger to ask for room.',
    hintSantaHat: 'Return the fallen hat to its owner.',
    hintSantaHatSelected: 'Select its owner to hand it back.',
    hintChair: 'Pull out his chair from the table.',
    hintChairSelected: 'Select the space beside the table.',
    a11yBowl: 'Noodle bowl',
    a11yServingCounter: 'Serving counter',
    a11yCrosswalkButton: 'Pedestrian crossing button',
    a11yBodegaCat: 'Bodega cat in the window',
    a11yMandarin1: 'First mandarin',
    a11yMandarin2: 'Second mandarin',
    a11yPaperBag: 'Paper bag of mandarins',
    a11ySubwayDisplay: 'Platform arrival sign',
    a11yPassenger: 'Seated passenger',
    a11ySantaHat: 'Fallen Santa hat',
    a11ySantaOwner: 'Hat owner',
    a11yChair: 'Empty dining chair',
    a11yChairSpot: 'Space beside the table',
    a11yBooks: 'Three little books on the shelf',
    a11yPizzaRat: 'Subway rat',
    a11yPigeon: 'Pigeon on the lamppost',
    a11yAnthora: 'Blue-and-white coffee cup',
    a11yFridgeArt: 'Crayon drawing on the fridge',
    a11yStreetLamp: 'Warm streetlamp',
    a11ySubwayRats: 'Subway rats',
    a11yGuardCat: 'Sidewalk cat',
    subwayDisplayWait: '1 min',
    subwayDisplayArriving: 'Arriving',
    guardCatDiscovery: 'A cat blinks slowly as he passes.',
    subwayDisplayDiscovery: 'Still 1 min. No rush.',
    booksDiscovery: 'Three little spines: “tomorrow,” “tomorrow,” “tomorrow.”',
    pizzaRatDiscovery: 'A subway rat hurries under the bench.',
    pigeonDiscovery: 'A pigeon coos softly from the lamppost.',
    anthoraDiscovery: 'Blue-and-white coffee cup: “We are happy to serve you.”',
    fridgeArtDiscovery: 'A crayon drawing: stick figures around a steaming bowl.',
    streetLampDiscovery: 'Warm light pools on the snow ahead.',
  },
  zh: {
    title: '回家的路',
    framing: '一段想象中的回家之路，谨以此献给 Jacky Liang。',
    start: '开始',
    close: '关闭',
    loading: '正在载入',

    pauseAria: '暂停',
    soundMuteAria: '静音',
    soundUnmuteAria: '开启声音',
    captionsOnAria: '字幕：开',
    captionsOffAria: '字幕：关',
    snapAria: '保存纯净画面 (P)',
    snapSaved: '已保存',
    snapBtn: '保存画面',
    langToggleLabel: 'EN',
    langToggleAria: '切换为英文',

    pauseTitle: '已暂停',
    resume: '继续',
    replay: '再走一遍',
    restart: '再走一遍',
    language: '语言',
    langEn: 'EN',
    langZh: '简体中文',
    captions: '字幕',
    reducedMotion: '减弱动态效果',
    doorControl: '扶门方式',
    doorHold: '按住扶门',
    doorToggle: '轻点切换',
    sound: '声音',
    mute: '静音',
    unmute: '开启声音',
    on: '开',
    off: '关',
    messageFromHome: '家里的消息',
    pauseKeys: '移动：方向键 / WASD 或轻点 · 互动：E / 空格 · 暂停：Esc',
    reducedMotionOn: '减弱动态效果：开',
    reducedMotionOff: '减弱动态效果：关',

    journeyProgress: (step: number) => {
      const names = ['地铁站', '街道', '街区', '楼门口', '家'];
      const i = Math.max(0, Math.min(4, step));
      return `第 ${i + 1} / 5 幕：${names[i]}`;
    },

    speakerFamily: '家人',
    speakerNeighbor: '邻居',
    familyMessage: '给你留了一碗面。',

    verbs: {
      hold: '扶门',
      release: '松开',
      light: '开灯',
      keys: '掏钥匙',
      hang: '挂外套',
      slippers: '换鞋',
      pull: '拉椅',
      sit: '坐下',
      pet: '摸猫',
      return: '还帽',
      enter: '进门',
      exit: '出站',
      catch: '橘子',
      makeRoom: '让路',
      crosswalk: '绿灯',
      brushSnow: '拂雪',
      umbrella: '撑伞',
      wave: '挥手',
    },
    actionPillAria: (verb, holdable, toggleMode) =>
      holdable
        ? toggleMode
          ? `${verb}（轻点切换，或按 E / 空格）`
          : `${verb}（按住，或按住 E / 空格）`
        : `${verb}（轻点，或按 E / 空格）`,

    hintMove: '方向键 / WASD 或轻点画面行走',
    hintHoldDoor: '按住 E / 空格扶住门',
    hintToggleDoor: '按 E / 空格扶门，再按一次松开',
    hintWaitSignal: '等通行信号再过马路',
    hintAction: 'E / 空格',
    hintMoveTouch: '轻点画面，走到那里',
    hintHoldDoorTouch: '按住「扶门」扶住门',
    hintToggleDoorTouch: '轻点「扶门」开门，再点一次松开',
    hintActionTouch: '轻点按钮',

    catDiscovery: '杂货店的猫蹭了蹭他的手，呼噜呼噜。',
    neighborNod: '邻居点了点头。',
    walkSignalWait: '稍候',
    walkSignalGo: '通行',

    dedicationLine1: '面煮好了，平安回家',
    dedicationLine2: 'noodles ready, come home safe',

    mpStartCta: '同行',
    mpRegisterTitle: '选择同行伙伴',
    mpRegisterSubtitle: '',
    mpNameLabel: '昵称',
    mpNamePlaceholder: '昵称',
    mpCoatLabel: '毛色 / 外套',
    mpScarfLabel: '围巾',
    mpHatLabel: '头饰',
    mpCarryLabel: '随身物品',
    mpWishLabel: '祝愿',
    mpRoomLabel: '房间',
    mpRoomPlaceholder: '房间号',
    mpJoinBtn: '出发',
    mpBackBtn: '返回',
    mpEditAvatar: '更换装扮',
    mpHatNames: { none: '不戴', beanie: '毛线帽', santa: '圣诞帽', earmuffs: '耳罩' },
    mpCarryNames: {
      none: '空手',
      umbrella: '雨伞',
      coffee: '纽约咖啡',
      lantern: '纸灯笼',
      pizza: '一片披萨',
      mandarin: '橘子',
      sparkler: '仙女棒',
      boba: '珍珠奶茶',
      chrysanthemum: '白菊花',
      zongzi: '热粽子',
    },
    mpWishes: {
      safe_home: '愿每个人都能平安回家。',
      warm_noodles: '家里有一碗热面在等。',
      walk_together: '陪你走这一程。',
      cold_night: '冬夜里的一点暖意。',
    },
    mpEmotes: {
      nod: '点了点头',
      wave: '挥了挥手',
      cold: '天真冷。',
      safe: '早点休息。',
    },
    mpEmoteLabels: {
      nod: '点头',
      wave: '挥手',
      cold: '天真冷',
      safe: '早点休息',
    },
    mpUmbrellaToggle: '撑伞',
    mpRoomBadge: (code, count, local) =>
      local ? `本地同行 · ${count} 人` : `房间 ${code} · ${count} 人同行`,
    mpCopyInvite: '复制邀请链接',
    mpInviteCopied: '已复制邀请链接',
    mpLedgerTitleLabel: '一同走过回家的路',
    mpLedgerTitleCount: (total) => `${total.toLocaleString()} 位街坊一同走过回家的路`,
    mpLedgerFooter: (total, companions) =>
      companions.length > 0
        ? `同行街坊：${companions.join('、')}`
        : `${total.toLocaleString()} 位街坊一同走过回家的路`,
    mpWalkAgain: '再走一遍',
    mpEvents: {
      joined: (name) => `${name} 加入了同行。`,
      mandarin: (name) => `${name} 捡起滚落的橘子，轻轻放回 Jacky 的纸袋里。`,
      madeRoom: (name) => `${name} 在行李箱旁让出了一条路。`,
      crosswalk: (name) => `${name} 提前按下了过街灯。`,
      brushSnow: (name) => `${name} 帮 Jacky 拂去了肩上的雪。`,
      hat: (name) => `${name} 把掉落的圣诞帽还给了邻居。`,
      doorHeld: (name) => `${name} 为 Jacky 扶住了楼门。`,
      waveGoodbye: (name) => `${name} 在楼门口挥手道别。`,
      umbrellaShelter: '并肩撑伞走过风雪。',
    },

    // Legacy
    speakerFamilyPhone: '家人',
    phoneMessage: '给你留了一碗面。',
    speakerHomeWelcome: '家里',
    homeWelcome: '回来啦。',
    homeGreetLine1: '回来啦。',
    homeGreetLine2: '嗯。',
    homeGreetLine3: '趁热吃。',
    doorGreetNote: '还没掏出钥匙，门就开了。',
    speakerSanta: '邻居',
    santaThanks: '谢谢。',
    santaSwarmLine: '谢谢。',
    hintServeBowl: '把面碗拖到出餐台。',
    hintServeBowlSelected: '再轻点出餐台。',
    hintCrosswalk: '等通行信号再过马路',
    hintMandarins: '把两颗橘子放回纸袋里。',
    hintMandarinsSelected: '轻点敞开的纸袋。',
    hintSubwaySeat: '轻点座位旁的乘客，请他挪出空位。',
    hintSantaHat: '把帽子还给它的主人。',
    hintSantaHatSelected: '轻点帽子的主人。',
    hintChair: '把餐桌旁的空椅子拉开。',
    hintChairSelected: '轻点桌旁的位置。',
    a11yBowl: '热面碗',
    a11yServingCounter: '出餐台',
    a11yCrosswalkButton: '行人过街按钮',
    a11yBodegaCat: '杂货店橱窗里的猫',
    a11yMandarin1: '第一颗橘子',
    a11yMandarin2: '第二颗橘子',
    a11yPaperBag: '装橘子的纸袋',
    a11ySubwayDisplay: '站台到站牌',
    a11yPassenger: '座位上的乘客',
    a11ySantaHat: '掉落的圣诞帽',
    a11ySantaOwner: '帽子的主人',
    a11yChair: '餐桌旁的空椅子',
    a11yChairSpot: '桌旁空位',
    a11yBooks: '书架上的三本小书',
    a11yPizzaRat: '地铁小老鼠',
    a11yPigeon: '路灯上的鸽子',
    a11yAnthora: '蓝白纽约咖啡杯',
    a11yFridgeArt: '冰箱上的蜡笔画',
    a11yStreetLamp: '暖黄路灯',
    a11ySubwayRats: '地铁小老鼠',
    a11yGuardCat: '路边的小猫',
    subwayDisplayWait: '1 min',
    subwayDisplayArriving: '进站中',
    guardCatDiscovery: '小猫朝他慢慢眨了眨眼。',
    subwayDisplayDiscovery: '依然是 1 min，不着急。',
    booksDiscovery: '三本小书的书脊写着：“tomorrow”、“tomorrow”、“tomorrow”。',
    pizzaRatDiscovery: '一只地铁小老鼠钻到了长椅底下。',
    pigeonDiscovery: '鸽子在路灯上轻轻咕咕叫着。',
    anthoraDiscovery: '蓝白咖啡杯：“很高兴为您服务。”',
    fridgeArtDiscovery: '冰箱上的蜡笔画：几个小人围着一碗热气腾腾的面。',
    streetLampDiscovery: '前方雪地上落着一片暖黄的灯光。',
  },
};
