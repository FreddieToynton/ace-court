// Progression + save system: account level (1-100) with season-pass style rewards,
// career ladder, daily challenges and stats. Stored locally (localStorage persists in the desktop app).
const KEY = 'acecourt.save.v1';

export const MAX_LEVEL = 100;
export const xpForLevel = (lvl) => 400 + lvl * 120; // XP needed to go from lvl -> lvl+1

// season-pass rewards: level -> cosmetic
export const REWARDS = {
  2: { slot: 'headband', id: 'navy', name: 'Navy Headband' },
  3: { slot: 'racket', id: 'white', name: 'Ivory Racket' },
  4: { slot: 'trim', id: 'purple', name: 'Royal Purple Trim' },
  5: { slot: 'shoes', id: 'grey', name: 'Slate Shoes' },
  7: { slot: 'headband', id: 'red', name: 'Crimson Headband' },
  9: { slot: 'racket', id: 'red', name: 'Crimson Racket' },
  11: { slot: 'trim', id: 'navy', name: 'Navy Trim' },
  13: { slot: 'shoes', id: 'navy', name: 'Navy Shoes' },
  15: { slot: 'racket', id: 'blue', name: 'Cobalt Racket' },
  18: { slot: 'headband', id: 'purple', name: 'Purple Headband' },
  20: { slot: 'trail', id: 'gold', name: 'Golden Ball Trail' },
  22: { slot: 'trim', id: 'sky', name: 'Sky Trim' },
  25: { slot: 'racket', id: 'purple', name: 'Amethyst Racket' },
  28: { slot: 'shoes', id: 'red', name: 'Crimson Shoes' },
  30: { slot: 'headband', id: 'mint', name: 'Mint Headband' },
  33: { slot: 'trim', id: 'red', name: 'Crimson Trim' },
  36: { slot: 'trail', id: 'fire', name: 'Fire Trail' },
  40: { slot: 'racket', id: 'chrome', name: 'Chrome Racket' },
  44: { slot: 'headband', id: 'black', name: 'Stealth Headband' },
  48: { slot: 'trim', id: 'black', name: 'Stealth Trim' },
  50: { slot: 'trail', id: 'rainbow', name: 'Rainbow Trail' },
  55: { slot: 'shoes', id: 'gold', name: 'Golden Shoes' },
  60: { slot: 'headband', id: 'gold', name: 'Golden Headband' },
  65: { slot: 'trim', id: 'gold', name: 'Gold Trim' },
  70: { slot: 'racket', id: 'neon', name: 'Neon Racket' },
  75: { slot: 'shoes', id: 'neon', name: 'Neon Shoes' },
  80: { slot: 'headband', id: 'neon', name: 'Neon Headband' },
  90: { slot: 'trail', id: 'plasma', name: 'Plasma Trail' },
  100: { slot: 'racket', id: 'gold', name: 'Champion\'s Gold Racket' },
};
export const TRAILS = { classic: '#f4ff9a', gold: '#ffd34d', fire: '#ff6a2a', rainbow: 'rainbow', plasma: '#7af0ff' };

export const CAREER = [
  { name: 'Ollie Brook',      country: 'GBR', diff: 0, games: 3, style: 'Steady baseliner',   look: { headband: 'white', racket: 'classic', trim: 'green', skin: 0xf1c7a5, hair: 0xc89a5a } },
  { name: 'Mateo Rivas',      country: 'ESP', diff: 0, games: 3, style: 'Loopy topspin',      look: { headband: 'red', racket: 'red', trim: 'red', skin: 0xd9a27a, hair: 0x2a1a10 } },
  { name: 'Kenji Arai',       country: 'JPN', diff: 1, games: 3, style: 'Counterpuncher',     look: { headband: 'navy', racket: 'blue', trim: 'navy', skin: 0xeec9a5, hair: 0x111111 } },
  { name: 'Luca Ferraro',     country: 'ITA', diff: 1, games: 4, style: 'Big forehand',       look: { headband: 'mint', racket: 'white', trim: 'sky', skin: 0xe2b38c, hair: 0x3a2512 } },
  { name: 'Femi Adebayo',     country: 'NGR', diff: 2, games: 4, style: 'Serve & volley',     look: { headband: 'gold', racket: 'gold', trim: 'gold', skin: 0x6b4128, hair: 0x111111 } },
  { name: 'Henrik Strand',    country: 'SWE', diff: 2, games: 4, style: 'Ice-cold baseliner', look: { headband: 'navy', racket: 'white', trim: 'navy', skin: 0xf4d4bb, hair: 0xe8d39a } },
  { name: 'Arjun Mehta',      country: 'IND', diff: 3, games: 5, style: 'Slice artist',       look: { headband: 'purple', racket: 'purple', trim: 'purple', skin: 0xb07a52, hair: 0x111111 } },
  { name: 'Rafa Okoro',       country: 'FRA', diff: 3, games: 5, style: 'All-court',          look: { headband: 'black', racket: 'chrome', trim: 'black', skin: 0x8a5a3c, hair: 0x1a1a1a } },
  { name: 'Viktor Lindqvist', country: 'SWE', diff: 4, games: 6, style: 'Grass-court legend', look: { headband: 'white', racket: 'gold', trim: 'gold', skin: 0xf1c7a5, hair: 0xd8b070 } },
  { name: 'The Champion',     country: '???', diff: 4, games: 6, style: 'Final boss',         look: { headband: 'neon', racket: 'neon', trim: 'black', skin: 0xc68a62, hair: 0x111111 } },
];
export const ROUND_NAMES = ['First Round', 'Second Round', 'Third Round', 'Fourth Round', 'Round of 16', 'Quarter-final I', 'Quarter-final II', 'Semi-final I', 'Semi-final II', 'THE FINAL'];

const CHALLENGE_POOL = [
  { id: 'aces', text: 'Serve {n} aces', n: 5, xp: 600 },
  { id: 'winners', text: 'Hit {n} winners', n: 10, xp: 600 },
  { id: 'drops', text: 'Win {n} points with a drop shot', n: 3, xp: 700 },
  { id: 'lobs', text: 'Win {n} points with a lob', n: 3, xp: 700 },
  { id: 'points', text: 'Win {n} points', n: 40, xp: 500 },
  { id: 'games', text: 'Win {n} games', n: 8, xp: 500 },
  { id: 'matches', text: 'Win {n} matches', n: 2, xp: 900 },
  { id: 'rally', text: 'Win a rally of {n}+ shots', n: 10, xp: 600 },
  { id: 'volleys', text: 'Win {n} points at the net (volley)', n: 4, xp: 700 },
  { id: 'love', text: 'Hold serve to love {n} times', n: 2, xp: 800 },
];

function today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function seeded(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }

function fresh() {
  return {
    name: 'You',
    level: 1, xp: 0, totalXp: 0,
    owned: { headband: ['white'], racket: ['classic'], shoes: ['white'], trim: ['green'], trail: ['classic'] },
    equipped: { headband: 'white', racket: 'classic', shoes: 'white', trim: 'green', trail: 'classic' },
    career: { unlocked: 0, stars: Array(CAREER.length).fill(0), titles: 0 },
    stats: { matches: 0, wins: 0, points: 0, aces: 0, winners: 0, longestRally: 0 },
    challenges: { day: '', list: [] },
    settings: { voice: true, sound: true, quality: 'high', difficulty: 1, games: 3 },
  };
}

export class Save {
  constructor() {
    this.data = fresh();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = Object.assign(fresh(), JSON.parse(raw));
    } catch {}
    this.refreshChallenges();
    this.listeners = [];
  }
  persist() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {} }
  reset() { this.data = fresh(); this.refreshChallenges(); this.persist(); }

  refreshChallenges() {
    const d = today();
    if (this.data.challenges.day === d) return;
    const rnd = seeded(d);
    const pool = CHALLENGE_POOL.slice();
    const list = [];
    while (list.length < 3) {
      const c = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      list.push({ id: c.id, text: c.text.replace('{n}', c.n), goal: c.n, xp: c.xp, progress: 0, done: false });
    }
    this.data.challenges = { day: d, list };
    this.persist();
  }

  // Award XP, returns array of {level, reward} level-ups
  addXp(amount) {
    const d = this.data; const ups = [];
    d.totalXp += amount;
    if (d.level >= MAX_LEVEL) return ups;
    d.xp += amount;
    while (d.level < MAX_LEVEL && d.xp >= xpForLevel(d.level)) {
      d.xp -= xpForLevel(d.level);
      d.level++;
      const r = REWARDS[d.level];
      if (r && !d.owned[r.slot].includes(r.id)) d.owned[r.slot].push(r.id);
      ups.push({ level: d.level, reward: r || null });
    }
    this.persist();
    return ups;
  }

  // challenge progress; value = absolute (for 'rally') or increment
  progress(id, inc = 1, absolute = false) {
    const done = [];
    for (const c of this.data.challenges.list) {
      if (c.id !== id || c.done) continue;
      c.progress = absolute ? Math.max(c.progress, inc) : c.progress + inc;
      if (c.progress >= c.goal) { c.progress = c.goal; c.done = true; done.push(c); }
    }
    if (done.length) this.persist();
    return done;
  }

  equip(slot, id) { if (this.data.owned[slot].includes(id)) { this.data.equipped[slot] = id; this.persist(); } }
}
