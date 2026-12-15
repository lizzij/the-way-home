/**
 * Persistent community walker ledger for The Way Home / 回家的路.
 * Stores registered neighbor avatars & curated wishes safely (no free-text spam).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'walkers.json');

export const VALID_SPECIES = [
  'human',
  'cat',
  'rat',
  'pigeon',
  'shiba',
  'raccoon',
  'fox',
  'panda',
  'redpanda',
  'bunny',
  'bear',
  'owl',
  'duck',
  'frog',
  'capybara',
  'robot',
  'tinbot',
  'snowman',
  'dog',
  'bird',
  'octopus',
  'anteater',
  'croc',
  'cow',
  'squirrel',
];
export const VALID_SKINS = ['porcelain', 'warm', 'olive', 'golden', 'chestnut', 'deep'];
export const VALID_HAIRS = ['short', 'bob', 'long', 'ponytail', 'bun', 'afro', 'braids', 'curly', 'bald', 'hijab'];
export const VALID_HAIR_COLORS = ['ink', 'espresso', 'chestnut', 'auburn', 'honey', 'silver', 'rose'];
export const VALID_FACIAL_HAIRS = ['none', 'stubble', 'beard', 'mustache'];
export const VALID_BUILDS = ['child', 'youth', 'adult', 'elder'];
export const VALID_OUTFITS = ['coat', 'long_coat', 'puffer'];
export const VALID_COATS = ['natural', 'navy', 'pine', 'camel', 'ochre', 'burgundy', 'plum', 'charcoal', 'snow'];
export const VALID_SCARVES = ['none', 'cream', 'gold', 'red', 'sage', 'sky'];
export const VALID_HATS = ['none', 'beanie', 'santa', 'earmuffs', 'beret', 'ushanka', 'turban', 'kippah', 'crown', 'halo'];
export const VALID_ACCESSORIES = ['none', 'glasses', 'shades', 'blush', 'headphones', 'backpack', 'cane', 'flower'];
export const VALID_CARRIES = ['none', 'umbrella', 'coffee', 'lantern', 'pizza', 'mandarin', 'sparkler', 'boba', 'chrysanthemum', 'zongzi'];
export const VALID_WISHES = ['safe_home', 'warm_noodles', 'walk_together', 'cold_night'];

const BLOCKED_WORDS = [
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'asshole', 'bastard',
  'nigg', 'fagg', 'chink', 'gook', 'spic', 'kike', 'retard', 'slut', 'whore',
  'rape', 'kill', 'murder', 'stomp', 'dead', 'die', 'nazi', 'hitler', 'kkk',
  'http', 'www', '.com', '.net', '.org', '.gg',
  '操你', '草泥', '傻逼', '煞笔', '妈的', '去死', '支那', '废物', '垃圾',
];

// Keep public ledger free of free-text name griefing by default; set PERSIST_CUSTOM_NAMES=true to persist custom names.
const PERSIST_CUSTOM_NAMES = process.env.PERSIST_CUSTOM_NAMES === 'true';

const SEED_WALKERS = [
  {
    id: 'seed-17',
    name: 'Robot',
    avatar: { species: 'robot', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'gold', hat: 'santa', accessory: 'blush', carry: 'lantern' },
    wish: 'walk_together',
    completedAt: '2026-12-14T22:10:00Z',
  },
  {
    id: 'seed-18',
    name: 'Snowman',
    avatar: { species: 'snowman', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'santa', accessory: 'blush', carry: 'mandarin' },
    wish: 'safe_home',
    completedAt: '2026-12-14T22:25:00Z',
  },
  {
    id: 'seed-1',
    name: 'Mochi',
    avatar: { species: 'cat', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'santa', accessory: 'blush', carry: 'lantern' },
    wish: 'safe_home',
    completedAt: '2026-12-10T22:15:00Z',
  },
  {
    id: 'seed-2',
    name: 'Grandma Mei',
    avatar: { species: 'human', skin: 'warm', hair: 'bun', hairColor: 'silver', facialHair: 'none', build: 'elder', outfit: 'long_coat', coat: 'plum', scarf: 'cream', hat: 'none', accessory: 'cane', carry: 'chrysanthemum' },
    wish: 'warm_noodles',
    completedAt: '2026-12-10T23:02:00Z',
  },
  {
    id: 'seed-3',
    name: 'Marcus',
    avatar: { species: 'human', skin: 'deep', hair: 'afro', hairColor: 'ink', facialHair: 'stubble', build: 'adult', outfit: 'puffer', coat: 'ochre', scarf: 'gold', hat: 'none', accessory: 'headphones', carry: 'boba' },
    wish: 'walk_together',
    completedAt: '2026-12-11T00:18:00Z',
  },
  {
    id: 'seed-4',
    name: 'Pip',
    avatar: { species: 'pigeon', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'cream', hat: 'santa', accessory: 'shades', carry: 'coffee' },
    wish: 'safe_home',
    completedAt: '2026-12-11T01:05:00Z',
  },
  {
    id: 'seed-5',
    name: 'Nadia',
    avatar: { species: 'human', skin: 'olive', hair: 'hijab', hairColor: 'espresso', facialHair: 'none', build: 'adult', outfit: 'long_coat', coat: 'navy', scarf: 'sage', hat: 'none', accessory: 'glasses', carry: 'lantern' },
    wish: 'safe_home',
    completedAt: '2026-12-11T19:40:00Z',
  },
  {
    id: 'seed-6',
    name: 'Rizzo',
    avatar: { species: 'rat', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'gold', hat: 'crown', accessory: 'none', carry: 'pizza' },
    wish: 'walk_together',
    completedAt: '2026-12-11T21:12:00Z',
  },
  {
    id: 'seed-7',
    name: 'Harpreet',
    avatar: { species: 'human', skin: 'chestnut', hair: 'short', hairColor: 'ink', facialHair: 'beard', build: 'adult', outfit: 'long_coat', coat: 'camel', scarf: 'gold', hat: 'turban', accessory: 'glasses', carry: 'umbrella' },
    wish: 'safe_home',
    completedAt: '2026-12-12T00:25:00Z',
  },
  {
    id: 'seed-8',
    name: 'Maya',
    avatar: { species: 'human', skin: 'chestnut', hair: 'braids', hairColor: 'espresso', facialHair: 'none', build: 'child', outfit: 'puffer', coat: 'burgundy', scarf: 'sky', hat: 'none', accessory: 'backpack', carry: 'boba' },
    wish: 'warm_noodles',
    completedAt: '2026-12-12T03:11:00Z',
  },
  {
    id: 'seed-9',
    name: 'Yuzu',
    avatar: { species: 'shiba', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'sage', hat: 'beanie', accessory: 'backpack', carry: 'mandarin' },
    wish: 'warm_noodles',
    completedAt: '2026-12-12T20:44:00Z',
  },
  {
    id: 'seed-10',
    name: 'Barnaby',
    avatar: { species: 'owl', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'cream', hat: 'earmuffs', accessory: 'glasses', carry: 'lantern' },
    wish: 'cold_night',
    completedAt: '2026-12-13T01:30:00Z',
  },
  {
    id: 'seed-11',
    name: 'Bao',
    avatar: { species: 'panda', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'santa', accessory: 'blush', carry: 'zongzi' },
    wish: 'warm_noodles',
    completedAt: '2026-12-13T18:55:00Z',
  },
  {
    id: 'seed-12',
    name: 'Kuma',
    avatar: { species: 'redpanda', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'gold', hat: 'beret', accessory: 'backpack', carry: 'lantern' },
    wish: 'safe_home',
    completedAt: '2026-12-13T22:08:00Z',
  },
  {
    id: 'seed-13',
    name: 'Capy',
    avatar: { species: 'capybara', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'sage', hat: 'none', accessory: 'flower', carry: 'mandarin' },
    wish: 'walk_together',
    completedAt: '2026-12-14T00:15:00Z',
  },
  {
    id: 'seed-14',
    name: 'Kit',
    avatar: { species: 'fox', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'cream', hat: 'ushanka', accessory: 'none', carry: 'sparkler' },
    wish: 'cold_night',
    completedAt: '2026-12-14T02:20:00Z',
  },
  {
    id: 'seed-15',
    name: 'Clover',
    avatar: { species: 'bunny', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'sky', hat: 'earmuffs', accessory: 'blush', carry: 'sparkler' },
    wish: 'safe_home',
    completedAt: '2026-12-14T04:10:00Z',
  },
  {
    id: 'seed-16',
    name: 'Bandit',
    avatar: { species: 'raccoon', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'red', hat: 'ushanka', accessory: 'backpack', carry: 'lantern' },
    wish: 'cold_night',
    completedAt: '2026-12-14T06:00:00Z',
  },
  {
    id: 'seed-19',
    name: 'Buddy',
    avatar: { species: 'dog', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'sky', hat: 'beanie', accessory: 'none', carry: 'boba' },
    wish: 'warm_noodles',
    completedAt: '2026-12-14T08:15:00Z',
  },
  {
    id: 'seed-20',
    name: 'Tin',
    avatar: { species: 'tinbot', skin: 'warm', hair: 'short', hairColor: 'ink', facialHair: 'none', build: 'adult', outfit: 'coat', coat: 'natural', scarf: 'cream', hat: 'none', accessory: 'headphones', carry: 'chrysanthemum' },
    wish: 'safe_home',
    completedAt: '2026-12-14T09:30:00Z',
  },
];

export function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'Neighbor';
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\ufeff<>`"'\\@]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Neighbor';
  const chars = Array.from(cleaned).slice(0, 14).join('');
  // Normalize leetspeak & strip separators so simple obfuscation doesn't bypass the filter.
  const folded = chars
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/[\s._\-*]+/g, '');
  const lower = chars.toLowerCase();
  if (BLOCKED_WORDS.some((w) => lower.includes(w) || folded.includes(w))) return 'Neighbor';
  return chars;
}

export function sanitizeAvatar(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const species = VALID_SPECIES.includes(a.species) ? a.species : 'human';
  return {
    species,
    skin: VALID_SKINS.includes(a.skin) ? a.skin : 'warm',
    hair: VALID_HAIRS.includes(a.hair) ? a.hair : 'short',
    hairColor: VALID_HAIR_COLORS.includes(a.hairColor) ? a.hairColor : 'ink',
    facialHair: VALID_FACIAL_HAIRS.includes(a.facialHair) ? a.facialHair : 'none',
    build: VALID_BUILDS.includes(a.build) ? a.build : 'adult',
    outfit: VALID_OUTFITS.includes(a.outfit) ? a.outfit : 'coat',
    coat: VALID_COATS.includes(a.coat) ? a.coat : (species === 'human' ? 'pine' : 'natural'),
    scarf: VALID_SCARVES.includes(a.scarf) ? a.scarf : 'cream',
    hat: VALID_HATS.includes(a.hat) ? a.hat : 'beanie',
    accessory: VALID_ACCESSORIES.includes(a.accessory) ? a.accessory : 'none',
    carry: VALID_CARRIES.includes(a.carry) ? a.carry : 'none',
  };
}

export function sanitizeWish(raw) {
  return VALID_WISHES.includes(raw) ? raw : 'safe_home';
}

export class LedgerStore {
  constructor() {
    this.totalWalks = SEED_WALKERS.length;
    this.walkers = SEED_WALKERS.map((w) => ({ ...w, avatar: { ...w.avatar } }));
    this.load();
  }

  load() {
    try {
      if (!fs.existsSync(DATA_FILE)) {
        this.save();
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (typeof parsed.totalWalks === 'number' && parsed.totalWalks >= SEED_WALKERS.length) {
        this.totalWalks = parsed.totalWalks;
      }
      if (Array.isArray(parsed.walkers) && parsed.walkers.length > 0) {
        this.walkers = parsed.walkers.slice(0, 200).map((w) => ({
          id: String(w.id || ''),
          name: sanitizeName(w.name),
          avatar: sanitizeAvatar(w.avatar),
          wish: sanitizeWish(w.wish),
          completedAt: String(w.completedAt || new Date().toISOString()),
        }));
      }
    } catch {
      this.save();
    }
  }

  save() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(
        tmp,
        JSON.stringify({ totalWalks: this.totalWalks, walkers: this.walkers }, null, 2),
        'utf8',
      );
      fs.renameSync(tmp, DATA_FILE);
    } catch {
      // Non-fatal on read-only fs
    }
  }

  recordWalk(profile) {
    const entry = {
      id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: PERSIST_CUSTOM_NAMES ? sanitizeName(profile.name) : 'Neighbor',
      avatar: sanitizeAvatar(profile.avatar),
      wish: sanitizeWish(profile.wish),
      completedAt: new Date().toISOString(),
    };
    this.totalWalks += 1;
    // Deduplicate same name if recently added so the list stays varied, while always incrementing totalWalks
    const filtered = this.walkers.filter((w) => w.name !== entry.name || w.id.startsWith('seed-'));
    this.walkers = [entry, ...filtered].slice(0, 120);
    this.save();
    return entry;
  }

  getSummary(limit = 24) {
    return {
      totalWalks: this.totalWalks,
      recent: this.walkers.slice(0, limit),
    };
  }

  pickPastWalkers(excludeNames = new Set(), count = 6) {
    const pool = this.walkers.filter((w) => !excludeNames.has(w.name));
    const humans = pool.filter((w) => w.avatar.species === 'human');
    const animals = pool.filter((w) => w.avatar.species !== 'human');
    // Prioritize Santa-hat companions first within each group so SantaCon feels warm,
    // while guaranteeing a balanced mix of both diverse humans and adorable animals!
    const sortSanta = (arr) => [...arr].sort((a, b) => (b.avatar.hat === 'santa' ? 1 : 0) - (a.avatar.hat === 'santa' ? 1 : 0));
    const hList = sortSanta(humans);
    const aList = sortSanta(animals);
    const chosen = [];
    const seen = new Set();
    const take = (w) => {
      if (!w || seen.has(w.id)) return false;
      seen.add(w.id);
      chosen.push(w);
      return true;
    };
    // Interleave animals and humans: [animal, human, animal, human, animal, human]
    const maxPairs = Math.ceil(count / 2);
    for (let i = 0; i < maxPairs && chosen.length < count; i++) {
      if (i < aList.length && chosen.length < count) take(aList[i]);
      if (i < hList.length && chosen.length < count) take(hList[i]);
    }
    for (const w of pool) {
      if (chosen.length >= count) break;
      take(w);
    }
    return chosen.slice(0, count);
  }
}
