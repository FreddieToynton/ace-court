// Match engine: players, shots, rules + scoring, AI, replays, cameras and LAN sync.
import * as THREE from '../vendor/three.module.js';
import { COURT, SHOTS, DIFFICULTY, BALL_R } from './config.js';
import { Ball, solveShot, predict } from './ball.js';
import { PlayerModel } from './player.js';

const SIM_DT = 1 / 120;
const V3 = THREE.Vector3;
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const gauss = () => clamp(Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * Math.cos(2 * Math.PI * Math.random()), -2.5, 2.5);
const lerp = (a, b, t) => a + (b - a) * t;
const PT_NAMES = ['love', 'fifteen', 'thirty', 'forty'];
const PT_SHORT = ['0', '15', '30', '40'];

class P {
  constructor(i, side, model) {
    this.i = i; this.side = side; this.model = model;
    this.pos = new V3(0, 0, side * 12.3);
    this.vel = new V3();
    this.ctrl = 'ai';
    this.input = { mx: 0, mz: 0 };
    this.queue = null;
    this.serveTap = false;
    this.diff = DIFFICULTY[1];
    this.ai = { target: new V3(0, 0, side * 12.3), react: 0, plan: null, swung: false, style: 'base' };
    this.name = 'Player';
  }
}

export class Game {
  constructor({ scene, camera, stadium, audio, ui }) {
    this.scene = scene; this.camera = camera; this.stadium = stadium; this.audio = audio; this.ui = ui;
    this.ball = new Ball(scene);
    this.players = [new P(0, 1, new PlayerModel()), new P(1, -1, new PlayerModel())];
    for (const p of this.players) scene.add(p.model.root);
    this.phase = 'idle';
    this.now = 0;
    this.acc = 0;
    this.frames = [];
    this.camPos = new V3(0, 18, 34);
    this.camLook = new V3(0, 0, 0);
    this.camMode = 'broadcast';
    this.viewSide = 1;
    this.onEvent = null; // callback for stats/UI (set by main)
    this.net = null;
    this.outbox = [];
    this.timer = 0;
    this.lastPointFrames = null;
  }

  // ---------- setup ----------
  start(opts) {
    this.opts = opts;
    this.mode = opts.mode; // 'quick' | 'career' | 'demo' | 'host' | 'guest'
    this.isGuest = opts.mode === 'guest';
    this.isDemo = opts.mode === 'demo';
    this.localIndex = this.isGuest ? 1 : 0;
    this.viewSide = this.isGuest ? -1 : 1;
    this.gamesToWin = opts.games || 3;
    const [a, b] = this.players;
    a.name = opts.names[0]; b.name = opts.names[1];
    a.model.setLook(opts.looks[0]); b.model.setLook(opts.looks[1]);
    a.ctrl = this.isDemo ? 'ai' : this.isGuest ? 'remote' : 'human';
    b.ctrl = opts.mode === 'host' ? 'remote' : this.isGuest ? 'human' : 'ai';
    a.diff = DIFFICULTY[opts.demoDiff ?? 3];
    b.diff = DIFFICULTY[opts.difficulty ?? 1];
    this.trail = opts.trail || '#f4ff9a';
    this.score = { pts: [0, 0], games: [0, 0], sets: [0, 0], tb: false, server: Math.random() < 0.5 ? 0 : 1, tbFirst: 0, serveNum: 1 };
    if (this.isDemo) this.score.server = 0;
    this.stats = [{ aces: 0, winners: 0, errors: 0, points: 0 }, { aces: 0, winners: 0, errors: 0, points: 0 }];
    this.autoReplay = opts.autoReplay !== false;
    this.paused = false;
    this.matchOver = false;
    this.pushScoreboard();
    if (this.isGuest) { this.phase = 'net'; this.camMode = 'intro'; this.introT = 0; return; }
    this.camMode = this.isDemo ? 'orbit' : 'intro';
    this.introT = 0;
    this.setupPoint();
    this.phase = this.isDemo ? 'serve' : 'intro';
  }

  stop() { this.phase = 'idle'; this.ball.active = false; }

  get server() { return this.players[this.score.server]; }
  get receiver() { return this.players[1 - this.score.server]; }
  courtSign() { const s = this.score; return (s.pts[0] + s.pts[1]) % 2 === 0 ? 1 : -1; }

  setupPoint() {
    const sv = this.server, rc = this.receiver, cs = this.courtSign();
    sv.pos.set(cs * sv.side * 0.85, 0, sv.side * 12.25);
    const boxSign = -sv.side * cs;
    rc.pos.set(boxSign * 2.6, 0, rc.side * 12.6);
    for (const p of this.players) { p.vel.set(0, 0, 0); p.queue = null; p.ai.plan = null; p.ai.swung = false; p.model.swing = null; p.model.toss = 0; p.ai.target.copy(p.pos); }
    this.ball.active = false; this.ball.held = true; this.ball.spin = 0;
    this.ball.vel.set(0, 0, 0);
    this.rally = { lastHitter: -1, hits: 0, bounces: 0, isServe: false, lastShot: null, netHit: false, volley: false, box: null };
    this.frames = [];
    this.phaseT = 0;
    this.aiServeDelay = 0.9 + Math.random() * 0.6;
    this.holdBall();
  }

  holdBall() {
    const sv = this.server;
    this.ball.pos.set(sv.pos.x - sv.side * 0.0 + (sv.side > 0 ? 0.3 : -0.3), 1.0, sv.pos.z - sv.side * 0.25);
  }

  // ---------- input ----------
  // called by main for the local human with screen-space input
  setLocalInput(inp) {
    const p = this.players[this.localIndex];
    if (this.isGuest) { this.sendNet({ t: 'in', mx: inp.mx, mz: inp.mz, shots: inp.shots, serve: inp.serve }); return; }
    if (p.ctrl !== 'human') return;
    this.applyInput(p, inp);
  }
  applyInput(p, inp) {
    p.input.mx = inp.mx; p.input.mz = inp.mz;
    for (const s of inp.shots || []) this.pressShot(p, s);
    if (inp.serve) this.pressServe(p);
  }
  pressShot(p, shot) {
    if (this.phase === 'serve' || this.phase === 'toss') { if (p === this.server) this.pressServe(p, shot); return; }
    if (this.phase !== 'rally') return;
    p.queue = { shot, t: this.now };
    if (!p.model.swing) {
      const dx = (this.ball.pos.x - p.pos.x) * p.side;
      const high = this.ball.pos.y > 2.3 && this.ball.vel.y < 2;
      p.model.startSwing(high ? 'smash' : dx >= 0 ? 'fh' : 'bh', 0.5);
    }
  }
  pressServe(p, shot) {
    if (p !== this.server) return;
    if (this.phase === 'serve') { this.toss(); }
    else if (this.phase === 'toss' && this.ball.pos.y > 1.7) { this.hitServe(p, shot === 'slice' ? -0.6 : shot === 'topspin' ? 0.9 : null); }
  }

  toss() {
    const sv = this.server;
    this.phase = 'toss'; this.phaseT = 0;
    this.ball.held = false; this.ball.active = true;
    this.ball.pos.set(sv.pos.x + (sv.side > 0 ? 0.25 : -0.25), 1.5, sv.pos.z - sv.side * 0.35);
    this.ball.vel.set(0, 5.3, 0); this.ball.spin = 0;
    sv.model.toss = 0.01;
  }

  hitServe(p, spinOverride) {
    const s = this.score, cs = this.courtSign();
    const boxSign = -p.side * cs;
    const first = s.serveNum === 1;
    const y = this.ball.pos.y;
    const q = clamp(1 - Math.abs(y - 2.78) / 1.1, 0, 1);
    let mx = p.input.mx;
    if (p.ctrl === 'ai') mx = rnd(1);
    let tx = boxSign * 2.05 + mx * p.side * 1.75;
    tx = boxSign > 0 ? clamp(tx, 0.25, 3.85) : clamp(tx, -3.85, -0.25);
    let tz = -p.side * (COURT.serviceLine - 0.9);
    const err = (p.ctrl === 'ai' ? 0.3 : (1 - q) * 0.9 + 0.18) * (first ? 1 : 0.5);
    tx += gauss() * err; tz += gauss() * err * 0.8 * -p.side;
    if (p.ctrl === 'ai' && Math.random() < p.diff.faultP * (first ? 2.2 : 0.6)) tz += -p.side * (0.6 + Math.random() * 0.8);
    const spin = spinOverride ?? (first ? 0.25 : 0.85);
    const pow = p.ctrl === 'ai' ? p.diff.power : 0.85 + q * 0.25;
    const T = (first ? 0.47 : 0.66) / pow;
    const v = solveShot(this.ball.pos, tx, tz, T, spin, first ? 0.06 : 0.25);
    this.ball.vel.copy(v); this.ball.spin = spin;
    this.rally.isServe = true; this.rally.lastHitter = p.i; this.rally.hits = 1; this.rally.bounces = 0; this.rally.lastShot = 'serve';
    const bx = [0, COURT.halfSingles].map((v) => v * boxSign).sort((a, b) => a - b);
    const bz = [0, COURT.serviceLine].map((v) => -v * p.side).sort((a, b) => a - b);
    this.rally.box = { x0: bx[0] - BALL_R, x1: bx[1] + BALL_R, z0: bz[0] - BALL_R, z1: bz[1] + BALL_R };
    p.model.toss = 0; p.model.startSwing('serve', 0.55); p.model.swing.t = 0.45;
    this.ball.setTrailColor(p.i === this.localIndex && !this.isDemo ? this.trail : '#f4ff9a');
    this.phase = 'rally'; this.phaseT = 0;
    this.emit({ k: 'snd', s: 'hit', v: first ? 1.3 : 0.9 });
    this.emit({ k: 'speed', v: Math.round(v.length() * 3.6 * 1.3) });
  }

  // ---------- shots ----------
  reach(p) {
    const b = this.ball.pos;
    const dx = b.x - p.pos.x, dz = b.z - p.pos.z;
    return { d: Math.hypot(dx, dz), dx, dz, y: b.y };
  }
  canHit(p) {
    const r = this.rally, b = this.ball;
    if (this.phase !== 'rally' || r.isServe || r.lastHitter === p.i) return false;
    if (b.pos.z * p.side < 0.3 || r.bounces > 1) return false;
    const { d, y } = this.reach(p);
    return d < 1.6 && y > 0.08 && y < 3.0;
  }

  hit(p, shotName) {
    const b = this.ball, r = this.rally;
    const { d, dx, y } = this.reach(p);
    let shot = SHOTS[shotName] ? shotName : 'drive';
    const smash = y > 2.25 && b.vel.y < 3 && shotName !== 'lob' && shotName !== 'drop';
    const volley = r.bounces === 0;
    const heightPen = y < 0.3 ? (0.3 - y) * 2 : y > 1.6 ? (y - 1.6) * 0.35 : 0;
    let q = clamp(1 - Math.max(0, d - 0.75) / 1.0 - heightPen, 0.05, 1);
    if (p.ctrl === 'ai') q = clamp(q + 0.25, 0.2, 1);
    const S = SHOTS[shot];
    // aim
    let tx, depth;
    const hl = COURT.halfLen;
    if (p.ctrl === 'ai') {
      const opp = this.players[1 - p.i];
      tx = clamp(-opp.pos.x * 0.6 + rnd(3.2), -3.6, 3.6);
      depth = S.depth + rnd(0.05);
      if (shot === 'lob' || shot === 'drop') tx = rnd(2.8);
    } else {
      const mx = p.input.mx, mz = p.input.mz;
      tx = Math.abs(mx) > 0.2 ? mx * p.side * 3.3 : clamp(-b.pos.x * 0.45 + rnd(1.2), -3, 3);
      depth = S.depth + (mz < -0.2 ? 0.07 : mz > 0.2 ? -0.16 : 0);
      if (shot === 'drop') depth = 0.16 + (mz < -0.2 ? 0.08 : 0);
    }
    let tz = -p.side * depth * hl;
    const err = p.ctrl === 'ai' ? p.diff.error * 0.55 * (1.35 - q * 0.6) : (1 - q) * 1.5 + 0.15;
    tx += gauss() * err; tz += gauss() * err * 0.9 * -p.side;
    if (shot === 'drop') tz = -p.side * clamp(Math.abs(tz), 0.9, 5);
    let spin = S.spin, T;
    const dist = Math.hypot(tx - b.pos.x, tz - b.pos.z);
    const pow = p.ctrl === 'ai' ? p.diff.power : 0.88 + q * 0.2;
    if (smash) { shot = 'smash'; spin = 0.1; tz = -p.side * (hl - 1.5 + rnd(1.5)) ; T = (dist / 30) / pow; }
    else T = S.flight * Math.pow(dist / 22, 0.65) / pow;
    if (volley && !smash && shot !== 'drop' && shot !== 'lob') T *= 0.9;
    const v = solveShot(b.pos, tx, tz, T, spin, shot === 'lob' ? 1.2 : 0.18);
    b.vel.copy(v); b.spin = spin;
    this.phaseT = 0;
    r.lastHitter = p.i; r.hits++; r.bounces = 0; r.lastShot = shot; r.volley = volley && Math.abs(p.pos.z) < 6;
    p.queue = null;
    if (!p.model.swing) p.model.startSwing(smash ? 'smash' : dx * p.side >= 0 ? 'fh' : 'bh', 0.45);
    p.model.contact();
    const human = p.ctrl !== 'ai';
    this.ball.setTrailColor(human && p.i === this.localIndex ? this.trail : (SHOTS[shot]?.color ?? '#ffffff'));
    this.emit({ k: 'snd', s: 'hit', v: smash ? 1.4 : 0.6 + q * 0.6 });
    if (human) this.emit({ k: 'shot', who: p.i, shot: smash ? 'SMASH' : (volley ? 'Volley · ' : '') + (SHOTS[shot]?.label ?? shot), q });
    p.ai.plan = null; p.ai.swung = false;
    this.stadium.setExcitement(0.18 + Math.min(r.hits, 12) * 0.02);
  }

  // ---------- rules ----------
  onBounce(pos, impact) {
    this.emit({ k: 'snd', s: 'bounce', v: impact });
    if (this.phase !== 'rally') return;
    const r = this.rally;
    const sideIdx = pos.z > 0 ? 0 : 1;
    const hitter = r.lastHitter;
    if (r.isServe) {
      const B = r.box;
      const inBox = pos.x >= B.x0 && pos.x <= B.x1 && pos.z >= B.z0 && pos.z <= B.z1;
      if (inBox) { r.isServe = false; r.bounces = 1; return; }
      this.fault(r.netHit ? 'NET' : 'FAULT');
      return;
    }
    if (r.bounces === 0) {
      if (sideIdx === hitter) { this.pointTo(1 - hitter, r.netHit ? 'NET' : 'ERROR', 'error'); return; }
      const inCourt = Math.abs(pos.x) <= COURT.halfSingles + BALL_R && Math.abs(pos.z) <= COURT.halfLen + BALL_R;
      if (!inCourt) { this.pointTo(1 - hitter, 'OUT', 'out'); return; }
      r.bounces = 1;
      if (Math.abs(Math.abs(pos.x) - COURT.halfSingles) < 0.12 || Math.abs(Math.abs(pos.z) - COURT.halfLen) < 0.15) this.emit({ k: 'call', text: 'ON THE LINE', small: true });
      return;
    }
    // second bounce: receiver failed to return
    const ace = r.hits === 1;
    this.pointTo(hitter, ace ? 'ACE!' : 'WINNER!', ace ? 'ace' : 'winner');
  }

  fault(label) {
    const s = this.score;
    if (s.serveNum === 1) {
      s.serveNum = 2;
      this.emit({ k: 'call', text: label === 'NET' ? 'NET' : 'FAULT', sub: 'Second serve' });
      this.emit({ k: 'say', text: label === 'NET' ? 'Net. Fault.' : 'Fault' });
      this.phase = 'between'; this.phaseT = 0; this.betweenNext = 'serve2';
    } else {
      this.pointTo(1 - this.score.server, 'DOUBLE FAULT', 'df');
    }
  }

  pointTo(w, label, kind) {
    if (this.phase !== 'rally') return;
    const r = this.rally, s = this.score;
    this.phase = 'pointOver'; this.phaseT = 0;
    this.pointEndTime = this.now;
    const winner = this.players[w];
    this.stats[w].points++;
    if (kind === 'ace') this.stats[w].aces++;
    if (kind === 'winner') this.stats[w].winners++;
    const excite = clamp(0.35 + r.hits * 0.06 + (kind === 'winner' || kind === 'ace' ? 0.3 : 0), 0.3, 1);
    this.emit({ k: 'call', text: label, sub: kind === 'winner' || kind === 'ace' ? winner.name : r.hits > 6 ? `${r.hits}-shot rally` : '' });
    this.emit({ k: 'crowd', v: excite });
    if (kind === 'out') this.emit({ k: 'say', text: 'Out!' });
    winner.model.celebrate = kind === 'winner' || kind === 'ace' || r.hits > 8 ? 1.2 : 0;
    this.stadium.setExcitement(excite);
    // stats for progression
    this.emit({ k: 'stat', who: w, type: 'point' });
    if (kind === 'ace') this.emit({ k: 'stat', who: w, type: 'ace' });
    if (kind === 'winner' || kind === 'ace') {
      if (kind === 'winner') this.emit({ k: 'stat', who: w, type: 'winner' });
      if (r.lastShot === 'drop') this.emit({ k: 'stat', who: w, type: 'drop' });
      if (r.lastShot === 'lob') this.emit({ k: 'stat', who: w, type: 'lob' });
      if (r.volley) this.emit({ k: 'stat', who: w, type: 'volley' });
    }
    this.emit({ k: 'stat', who: w, type: 'rally', n: r.hits });
    this.highlight = kind === 'ace' || (kind === 'winner' && r.hits >= 3) || r.hits >= 7;
    this.pendingWinner = w;
    this.scorePoint(w);
  }

  scorePoint(w) {
    const s = this.score, o = 1 - w;
    s.pts[w]++;
    let gameWon = false;
    if (s.tb) {
      if (s.pts[w] >= 7 && s.pts[w] - s.pts[o] >= 2) gameWon = true;
    } else if (s.pts[w] >= 4 && s.pts[w] - s.pts[o] >= 2) gameWon = true;
    if (gameWon) { this.winGame(w); }
    else {
      if (s.tb) {
        const total = s.pts[0] + s.pts[1];
        s.server = (s.tbFirst + Math.floor((total + 1) / 2)) % 2;
        this.emit({ k: 'say', text: `${s.pts[0] === s.pts[1] ? s.pts[0] + ' all' : Math.max(...s.pts) + ' ' + Math.min(...s.pts) + ', ' + this.players[s.pts[0] > s.pts[1] ? 0 : 1].name}` });
      } else this.emit({ k: 'say', text: this.callScore() });
    }
    s.serveNum = 1;
    this.pushScoreboard();
  }

  callScore() {
    const s = this.score, a = s.pts[s.server], b = s.pts[1 - s.server];
    if (a >= 3 && b >= 3) {
      if (a === b) return 'Deuce';
      return `Advantage ${this.players[a > b ? s.server : 1 - s.server].name}`;
    }
    if (a === b) return `${PT_NAMES[a]} all`;
    return `${PT_NAMES[a]} ${PT_NAMES[b]}`;
  }

  pointText(i) {
    const s = this.score;
    if (s.tb) return String(s.pts[i]);
    const a = s.pts[i], b = s.pts[1 - i];
    if (a >= 3 && b >= 3) return a === b ? '40' : a > b ? 'AD' : '40';
    return PT_SHORT[Math.min(a, 3)];
  }

  winGame(w) {
    const s = this.score, o = 1 - w, N = this.gamesToWin;
    const held = w === s.server;
    const love = s.pts[o] === 0;
    s.games[w]++;
    s.pts = [0, 0];
    this.emit({ k: 'stat', who: w, type: 'game' });
    if (held && love && !s.tb) this.emit({ k: 'stat', who: w, type: 'love' });
    let setWon = false;
    if (s.tb) setWon = true;
    else if (s.games[w] >= N && s.games[w] - s.games[o] >= 2) setWon = true;
    if (setWon) {
      s.sets[w]++;
      this.matchOver = true;
      this.matchWinner = w;
      this.emit({ k: 'say', text: `Game, set and match, ${this.players[w].name}` });
      this.emit({ k: 'crowd', v: 1 });
      return;
    }
    if (s.tb) s.server = 1 - s.tbFirst;
    else s.server = 1 - s.server;
    if (s.games[0] === N && s.games[1] === N) { s.tb = true; s.tbFirst = s.server; this.emit({ k: 'say', text: `Game, ${this.players[w].name}. Tie-break.` }); }
    else this.emit({ k: 'say', text: `Game, ${this.players[w].name}` });
    this.emit({ k: 'call', text: 'GAME', sub: `${this.players[w].name}  ${s.games[0]}-${s.games[1]}`, big: true });
  }

  pushScoreboard() {
    const s = this.score;
    const sb = { names: this.players.map((p) => p.name), sets: s.sets, games: s.games, points: [this.pointText(0), this.pointText(1)], server: s.server, tb: s.tb, serveNum: s.serveNum };
    this.stadium.updateScoreboard(sb);
    this.emit({ k: 'score', sb });
  }

  // ---------- events ----------
  emit(ev) {
    if (this.mode === 'host') this.outbox.push(ev);
    this.applyEvent(ev);
  }
  applyEvent(ev) {
    const a = this.audio;
    if (ev.k === 'score') this.sb = ev.sb;
    switch (ev.k) {
      case 'snd':
        if (ev.s === 'hit') a.hit(ev.v); else if (ev.s === 'bounce') a.bounce(ev.v); else if (ev.s === 'net') a.net();
        break;
      case 'crowd': a.applause(ev.v, 1.5 + ev.v * 2); break;
      case 'say': if (!this.isDemo) a.say(ev.text); break;
    }
    if (this.onEvent && !this.isDemo) this.onEvent(ev);
  }

  // ---------- AI ----------
  aiThink(p, dt) {
    const b = this.ball, r = this.rally;
    const home = new V3(clamp(b.pos.x * 0.35, -2.5, 2.5), 0, p.side * 12.4);
    if (this.phase === 'serve' || this.phase === 'toss' || this.phase === 'between') { p.ai.target.copy(p.pos); return; }
    if (this.phase !== 'rally') { p.ai.target.copy(home); return; }
    const incoming = r.lastHitter !== p.i && r.lastHitter !== -1 && b.vel.z * p.side > 0;
    if (!incoming) {
      p.ai.plan = null;
      const opp = this.players[1 - p.i];
      if (r.lastHitter === p.i && r.lastShot === 'drop') home.z = p.side * 7;
      if (p.ai.style === 'net' && r.lastHitter === p.i && r.hits <= 3) home.z = p.side * 3.5;
      home.x = clamp(b.pos.x * 0.4 + opp.pos.x * 0.15, -3, 3);
      p.ai.target.copy(home); p.ai.react = p.diff.react;
      return;
    }
    if (p.ai.react > 0) { p.ai.react -= dt; return; }
    if (!p.ai.plan) {
      const path = predict(b.pos, b.vel, b.spin, 3.2);
      const speed = p.diff.speed;
      let best = null;
      for (const s of path) {
        if (s.p.z * p.side < 0.5) continue;
        if (r.isServe && s.bounces < 1) continue;
        if (s.bounces > 1) break;
        const okH = s.p.y > 0.35 && s.p.y < 1.7;
        const volleyOK = s.bounces === 0 && Math.abs(s.p.z) < 7 && s.p.y < 1.9 && s.p.y > 0.6;
        if (!(okH && s.bounces === 1) && !volleyOK) continue;
        const stand = new V3(s.p.x - 0.7 * p.side, 0, s.p.z + 0.25 * p.side);
        const need = stand.distanceTo(p.pos) / speed;
        if (need <= s.t + 0.05) { best = { stand, t: s.t }; if (s.p.y < 1.25 || s.bounces === 0) break; }
      }
      if (!best) {
        // can't make it cleanly: run toward the deepest reachable point
        const last = path.find((s) => s.bounces === 1 && s.p.y < 0.8 && s.p.z * p.side > 0) || path[path.length - 1];
        best = { stand: new V3(last.p.x - 0.6 * p.side, 0, last.p.z), t: last.t };
      }
      best.stand.x = clamp(best.stand.x, -8, 8);
      best.stand.z = p.side > 0 ? clamp(best.stand.z, 0.8, 18) : clamp(best.stand.z, -18, -0.8);
      p.ai.plan = best;
    }
    p.ai.target.copy(p.ai.plan.stand);
    if (this.canHit(p)) {
      const { d, y } = this.reach(p);
      const ideal = d < 1.2 && (y < 1.5 || this.rally.bounces === 0 || b.vel.y < 0);
      if (ideal || d < 1.5 && b.vel.z * p.side > 0 && Math.abs(b.pos.z - p.pos.z) < 0.4) {
        this.hit(p, this.aiChooseShot(p));
      } else if (!p.model.swing && d < 2.2) {
        p.model.startSwing((b.pos.x - p.pos.x) * p.side >= 0 ? 'fh' : 'bh', 0.5);
      }
    }
  }
  aiChooseShot(p) {
    const opp = this.players[1 - p.i];
    const mix = p.diff.shotMix;
    if (Math.abs(opp.pos.z) < 5 && Math.random() < 0.45) return 'lob';
    if (Math.abs(opp.pos.z) > 13.5 && Math.random() < 0.15 && mix.includes('drop')) return 'drop';
    let s = mix[(Math.random() * mix.length) | 0];
    if (s === 'drop' && Math.abs(p.pos.z) > 10) s = 'slice';
    if (s === 'lob' && Math.abs(opp.pos.z) > 9 && Math.random() < 0.7) s = 'topspin';
    return s;
  }

  // ---------- simulation ----------
  movePlayer(p, dt) {
    let dir;
    const live = this.phase === 'rally' || this.phase === 'pointOver';
    if (p.ctrl === 'ai') {
      const d = new V3().subVectors(p.ai.target, p.pos); d.y = 0;
      const dist = d.length();
      dir = dist > 0.08 ? d.multiplyScalar(Math.min(1, dist / 0.6) / dist) : new V3();
    } else {
      dir = new V3(p.input.mx * p.side, 0, p.input.mz * p.side);
      if (dir.lengthSq() > 1) dir.normalize();
    }
    let maxSpeed = p.ctrl === 'ai' ? p.diff.speed : 6.4;
    if (this.phase === 'serve' || this.phase === 'toss') {
      if (p === this.server) { dir.z = 0; maxSpeed = 2; }
    }
    if (!live && this.phase !== 'serve' && this.phase !== 'toss') maxSpeed *= 0.5;
    const want = dir.multiplyScalar(maxSpeed);
    const accel = 28;
    const dv = new V3().subVectors(want, p.vel);
    const m = dv.length(), lim = accel * dt;
    if (m > lim) dv.multiplyScalar(lim / m);
    p.vel.add(dv);
    p.pos.addScaledVector(p.vel, dt);
    p.pos.x = clamp(p.pos.x, -9.3, 9.3);
    if (p.side > 0) p.pos.z = clamp(p.pos.z, 0.5, 18.5); else p.pos.z = clamp(p.pos.z, -18.5, -0.5);
    if ((this.phase === 'serve' || this.phase === 'toss') && p === this.server) {
      const cs = this.courtSign();
      const lo = cs * p.side > 0 ? 0.15 : -4.0, hi = cs * p.side > 0 ? 4.0 : -0.15;
      p.pos.x = clamp(p.pos.x, lo, hi);
    }
  }

  simStep(dt) {
    this.now += dt;
    this.phaseT += dt;
    for (const p of this.players) {
      if (p.ctrl === 'ai') this.aiThink(p, dt);
      this.movePlayer(p, dt);
    }
    // serve phases
    if (this.phase === 'serve') {
      this.holdBall();
      const sv = this.server;
      if (sv.ctrl === 'ai' && this.phaseT > this.aiServeDelay) this.toss();
    } else if (this.phase === 'toss') {
      const sv = this.server;
      sv.model.toss += dt;
      if (sv.ctrl === 'ai' && this.ball.vel.y < 0 && this.ball.pos.y < 2.8 + rnd(0.15)) this.hitServe(sv, null);
      else if (this.ball.pos.y < 1.2 && this.ball.vel.y < 0) { this.phase = 'serve'; this.phaseT = 0; this.ball.held = true; this.ball.active = false; sv.model.toss = 0; this.aiServeDelay = 0.8; }
    }
    // human hits from the shot buffer
    if (this.phase === 'rally') {
      for (const p of this.players) {
        if (p.ctrl === 'ai' || !p.queue) continue;
        if (this.now - p.queue.t > 0.42) { p.queue = null; continue; }
        if (this.canHit(p)) this.hit(p, p.queue.shot);
      }
    }
    const events = this.ball.step(dt);
    for (const ev of events) {
      if (ev.type === 'net') { this.rally.netHit = true; this.emit({ k: 'snd', s: 'net' }); }
      if (ev.type === 'bounce') this.onBounce(ev.pos, ev.impact);
    }
    // safety resolution
    if (this.phase === 'rally') {
      const b = this.ball;
      const far = Math.abs(b.pos.z) > 24 || Math.abs(b.pos.x) > 14;
      const dead = b.pos.y <= BALL_R + 0.001 && b.vel.length() < 1.2;
      if (far || dead || this.phaseT > 12) {
        const r = this.rally;
        if (r.isServe) this.fault('FAULT');
        else if (r.bounces >= 1) this.pointTo(r.lastHitter, 'WINNER!', 'winner');
        else this.pointTo(1 - r.lastHitter, 'OUT', 'out');
      }
    }
  }

  // ---------- frame update ----------
  update(dt, t) {
    if (this.phase === 'idle') return;
    if (this.paused) { this.render(dt, 0); return; }
    if (this.isGuest) { this.updateGuest(dt); return; }
    if (this.phase === 'replay') { this.updateReplay(dt); return; }
    if (this.phase === 'intro') {
      this.introT += dt;
      this.render(dt, dt);
      if (this.introT > 6.5) { this.phase = 'serve'; this.phaseT = 0; this.camMode = 'broadcast'; this.emit({ k: 'intro-done' }); }
      return;
    }
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= SIM_DT) { this.acc -= SIM_DT; this.simStep(SIM_DT); }
    if (this.phase === 'between') {
      if (this.phaseT > 1.4) { this.setupPointKeepScore(); }
    } else if (this.phase === 'pointOver') {
      const wait = this.highlight && this.autoReplay ? 1.4 : 2.2;
      if (this.phaseT > wait) {
        this.lastPointFrames = this.frames.slice();
        if (this.highlight && this.autoReplay && !this.isDemo) this.startReplay();
        else this.nextPoint();
      }
    }
    this.recordFrame();
    this.render(dt, dt);
    if (this.mode === 'host') this.sendSnapshot();
  }

  setupPointKeepScore() {
    const sn = this.score.serveNum;
    this.setupPoint();
    this.score.serveNum = sn;
    this.phase = 'serve';
    this.pushScoreboard();
  }

  nextPoint() {
    if (this.matchOver) {
      this.phase = 'matchOver';
      this.camMode = 'celebrate';
      this.players[this.matchWinner].model.celebrate = 3;
      this.emit({ k: 'over', winner: this.matchWinner, score: { ...this.score }, stats: this.stats });
      if (this.isDemo) this.start(this.opts);
      return;
    }
    this.setupPoint();
    this.phase = 'serve'; this.phaseT = 0;
    this.camMode = this.isDemo ? 'orbit' : 'broadcast';
    this.pushScoreboard();
    this.emit({ k: 'replay-end' });
  }

  // ---------- replays ----------
  recordFrame() {
    if (this.phase === 'intro' || this.phase === 'replay') return;
    const f = {
      t: this.now,
      b: [this.ball.pos.x, this.ball.pos.y, this.ball.pos.z],
      h: this.ball.held,
      p: this.players.map((p) => [p.pos.x, p.pos.z, p.model.root.rotation.y, Math.hypot(p.vel.x, p.vel.z), ...p.model.getAnim()]),
    };
    this.frames.push(f);
    if (this.frames.length > 1800) this.frames.shift();
  }

  startReplay(frames) {
    const src = frames || this.lastPointFrames || this.frames;
    if (!src || src.length < 10) { if (!frames) this.nextPoint(); return; }
    const end = src[src.length - 1].t;
    const startT = Math.max(src[0].t, end - 7);
    this.rp = { frames: src.filter((f) => f.t >= startT), t: startT, start: startT, end, idx: 0, manual: !!frames, winner: this.pendingWinner ?? 0 };
    this.rp.hitTimes = [];
    // find last bounce/hit moment for super slow-mo (ball vertical velocity flips)
    const fr = this.rp.frames;
    for (let i = 2; i < fr.length; i++) {
      const vy0 = fr[i - 1].b[1] - fr[i - 2].b[1], vy1 = fr[i].b[1] - fr[i - 1].b[1];
      const vz0 = fr[i - 1].b[2] - fr[i - 2].b[2], vz1 = fr[i].b[2] - fr[i - 1].b[2];
      if (Math.sign(vz0) !== Math.sign(vz1) && Math.abs(vz1) > 0.01) this.rp.hitTimes.push(fr[i].t);
      else if (vy0 < 0 && vy1 > 0) this.rp.hitTimes.push(fr[i].t);
    }
    this.rp.prevPhase = this.phase;
    this.phase = 'replay';
    this.camMode = 'replay';
    this.ball.trailColor.set('#ffffff');
    this.emit({ k: 'replay-start' });
  }

  endReplay() {
    if (!this.rp) return;
    const manual = this.rp.manual;
    this.rp = null;
    if (this.isGuest) { this.phase = 'net'; this.camMode = 'broadcast'; this.applyEvent({ k: 'replay-end' }); return; }
    this.nextPoint();
  }

  replayRate() {
    const rp = this.rp;
    let rate = 0.45;
    for (const ht of rp.hitTimes) if (Math.abs(rp.t - ht) < 0.35) rate = 0.18;
    if (rp.end - rp.t < 1.0) rate = Math.min(rate, 0.25);
    return rate;
  }

  updateReplay(dt) {
    const rp = this.rp;
    const rate = this.replayRate();
    this.audio.slow = 0.6;
    rp.t += dt * rate;
    const fr = rp.frames;
    while (rp.idx < fr.length - 2 && fr[rp.idx + 1].t < rp.t) rp.idx++;
    const a = fr[rp.idx], b = fr[Math.min(rp.idx + 1, fr.length - 1)];
    const k = b.t > a.t ? clamp((rp.t - a.t) / (b.t - a.t), 0, 1) : 0;
    this.ball.pos.set(lerp(a.b[0], b.b[0], k), lerp(a.b[1], b.b[1], k), lerp(a.b[2], b.b[2], k));
    this.ball.vel.set((b.b[0] - a.b[0]) / Math.max(1e-4, b.t - a.t), (b.b[1] - a.b[1]) / Math.max(1e-4, b.t - a.t), (b.b[2] - a.b[2]) / Math.max(1e-4, b.t - a.t));
    this.ball.held = a.h;
    this.players.forEach((p, i) => {
      const pa = a.p[i], pb = b.p[i];
      p.pos.set(lerp(pa[0], pb[0], k), 0, lerp(pa[1], pb[1], k));
      p.model.setAnim(pa.slice(4));
      if (p.model.swing) p.model.swing.t = lerp(pa[6], pb[6] < pa[6] ? 1 : pb[6], k);
      p.replaySpeed = pa[3];
      p.model.root.rotation.y = pa[2];
    });
    this.replayProgress = (rp.t - rp.start) / Math.max(0.1, rp.end - rp.start);
    this.render(dt, 0);
    if (rp.t >= rp.end) { this.audio.slow = 1; this.endReplay(); }
  }

  skipReplay() { if (this.phase === 'replay') { this.audio.slow = 1; this.endReplay(); } }
  instantReplay() {
    if (this.phase === 'pointOver' || this.phase === 'serve') {
      const fr = this.phase === 'pointOver' ? this.frames.slice() : this.lastPointFrames;
      if (!fr) return;
      if (this.phase === 'pointOver') this.lastPointFrames = fr;
      if (this.phase === 'serve' && !this.isGuest) { this.startReplay(fr); this.rp.manual = true; this.rp.resumeServe = true; return; }
      this.startReplay(fr);
    } else if (this.isGuest && this.lastPointFrames) { this.startReplay(this.lastPointFrames); }
  }

  // ---------- rendering / cameras ----------
  render(dt, simDt) {
    for (const p of this.players) {
      const spd = this.phase === 'replay' ? p.replaySpeed || 0 : this.isGuest ? p.netSpeed || 0 : Math.hypot(p.vel.x, p.vel.z);
      p.model.root.position.copy(p.pos);
      // face the net, turn slightly toward the ball
      const base = p.side > 0 ? Math.PI : 0;
      const tow = Math.atan2(this.ball.pos.x - p.pos.x, (this.ball.pos.z - p.pos.z)) ;
      let target = base;
      if (this.ball.active && (this.ball.pos.z * p.side > 0)) {
        let d = tow - base; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        target = base + clamp(d, -0.8, 0.8) * 0.5;
      }
      if (this.phase !== 'replay') p.model.root.rotation.y += (target - p.model.root.rotation.y) * Math.min(1, dt * 8);
      p.model.update(this.phase === 'replay' ? 0 : simDt || dt, spd, this.phase !== 'replay' && !this.isGuest);
    }
    this.ball.mesh.visible = true;
    this.ball.updateVisual(this.phase !== 'serve');
    if (this.trail === 'rainbow' && this.phase !== 'replay') this.ball.trailColor.setHSL((this.now * 0.6) % 1, 0.9, 0.6);
    this.updateCamera(dt);
  }

  updateCamera(dt) {
    const cam = this.camera, b = this.ball.pos, vs = this.viewSide;
    let pos = new V3(), look = new V3(), k = 1 - Math.exp(-dt * 3.5), fov = 42;
    const me = this.players[this.localIndex];
    switch (this.camMode) {
      case 'intro': {
        const t = Math.min(1, this.introT / 6.5), e = t * t * (3 - 2 * t);
        const ang = lerp(-2.4, -0.05, e) * vs + (vs < 0 ? Math.PI : 0);
        const h = lerp(17, 7.4, e);
        pos.set(Math.sin(ang) * lerp(17, 9, e), h, Math.cos(ang) * lerp(27, 21.5, e));
        look.set(0, lerp(3, 0.4, e), lerp(0, -2.5 * vs, e));
        k = 1; fov = lerp(50, 42, e);
        break;
      }
      case 'orbit': {
        const a = this.now * 0.06;
        pos.set(Math.sin(a) * 15, 9 + Math.sin(a * 0.7) * 2.5, Math.cos(a) * 24);
        look.set(b.x * 0.3, 0.5, b.z * 0.3);
        k = 1 - Math.exp(-dt * 1.5);
        break;
      }
      case 'low': {
        pos.set(me.pos.x * 0.6, 3.3, me.pos.z + 7.5 * vs);
        look.set(b.x * 0.3 + me.pos.x * 0.2, 0.8, -vs * 6);
        fov = 55;
        break;
      }
      case 'locker': {
        const w = this.players[0];
        pos.set(w.pos.x + 1.1, 1.55, w.pos.z - w.side * 3.0);
        look.set(w.pos.x + 0.35, 1.15, w.pos.z);
        fov = 36; k = 1 - Math.exp(-dt * 3);
        break;
      }
      case 'celebrate': {
        const w = this.players[this.matchWinner ?? 0];
        const a = this.now * 0.35;
        pos.set(w.pos.x + Math.sin(a) * 4, 1.9, w.pos.z + Math.cos(a) * 4);
        look.set(w.pos.x, 1.3, w.pos.z);
        fov = 38; k = 1 - Math.exp(-dt * 2);
        break;
      }
      case 'replay': {
        const p = this.replayProgress || 0;
        const v = this.ball.vel.clone(); v.y = 0;
        if (p < 0.4) {
          // low sideline tracking pan
          pos.set(9.6, 1.5, clamp(b.z * 0.85, -16, 16));
          look.copy(b);
          fov = 32; k = 1 - Math.exp(-dt * 4);
        } else if (p < 0.78) {
          // ball-chase close-up
          if (v.lengthSq() < 0.01) v.set(0, 0, -1);
          v.normalize();
          pos.copy(b).addScaledVector(v, -2.6); pos.y = Math.max(0.6, b.y + 0.7); pos.x += 0.8;
          look.copy(b).addScaledVector(v, 2);
          fov = 48; k = 1 - Math.exp(-dt * 6);
        } else {
          // close-up on the point winner
          const w = this.players[this.rp?.winner ?? 0];
          const a = (p - 0.78) * 4 - 0.6;
          pos.set(w.pos.x + Math.sin(a) * 3.4, 1.7, w.pos.z - w.side * Math.cos(a) * 3.4);
          look.set(w.pos.x, 1.25, w.pos.z);
          fov = 34; k = 1 - Math.exp(-dt * 3);
        }
        break;
      }
      default: { // broadcast
        pos.set(b.x * 0.22 + me.pos.x * 0.12, 7.4, 21.5 * vs);
        look.set(b.x * 0.2, 0.2, -2.8 * vs);
        if (this.phase === 'pointOver') { pos.y = 6.4; pos.z = 19.5 * vs; }
      }
    }
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
  }

  toggleCamera() { if (this.camMode === 'broadcast') this.camMode = 'low'; else if (this.camMode === 'low') this.camMode = 'broadcast'; }

  // ---------- networking ----------
  attachNet(net) { this.net = net; }
  sendNet(msg) { if (this.net) this.net.send(msg); }
  sendSnapshot() {
    this.snapTick = (this.snapTick || 0) + 1;
    if (this.snapTick % 2 && !this.outbox.length) return;
    const msg = {
      t: 's', ph: this.phase === 'replay' ? 'pointOver' : this.phase, now: this.now,
      b: [this.ball.pos.x, this.ball.pos.y, this.ball.pos.z, this.ball.vel.x, this.ball.vel.y, this.ball.vel.z, this.ball.held ? 1 : 0, this.ball.spin],
      p: this.players.map((p) => [p.pos.x, p.pos.z, p.model.root.rotation.y, Math.hypot(p.vel.x, p.vel.z), ...p.model.getAnim()]),
      ev: this.outbox,
    };
    this.outbox = [];
    this.sendNet(msg);
  }
  onNet(msg) {
    if (msg.t === 'in' && this.mode === 'host') {
      this.applyInput(this.players[1], msg);
    } else if (msg.t === 's' && this.isGuest) {
      this.snap = msg;
      for (const ev of msg.ev || []) {
        if (ev.k === 'replay-start') { this.lastPointFrames = this.frames.slice(); this.startReplay(this.lastPointFrames); continue; }
        if (ev.k === 'replay-end') { if (this.phase === 'replay') { this.rp = null; this.phase = 'net'; this.audio.slow = 1; } this.frames = []; }
        if (ev.k === 'over') { this.matchWinner = ev.winner; this.camMode = 'celebrate'; }
        if (ev.k === 'intro-done') this.camMode = 'broadcast';
        if (ev.k === 'stat' && ev.type === 'point') this.pendingWinner = ev.who;
        this.applyEvent(ev);
      }
    }
  }
  updateGuest(dt) {
    if (this.camMode === 'intro') { this.introT += dt; if (this.introT > 6.5) this.camMode = 'broadcast'; }
    if (this.phase === 'replay') { this.updateReplay(dt); return; }
    const s = this.snap;
    if (s) {
      this.now = s.now;
      const k = Math.min(1, dt * 20);
      const tb = new V3(s.b[0], s.b[1], s.b[2]);
      if (this.ball.pos.distanceTo(tb) > 1.5) this.ball.pos.copy(tb); else this.ball.pos.lerp(tb, k);
      // extrapolate a little toward the next snapshot
      this.ball.vel.set(s.b[3], s.b[4], s.b[5]);
      this.ball.held = !!s.b[6]; this.ball.active = true;
      this.players.forEach((p, i) => {
        const a = s.p[i];
        p.pos.x = lerp(p.pos.x, a[0], k); p.pos.z = lerp(p.pos.z, a[1], k);
        p.model.root.rotation.y = a[2]; p.netSpeed = a[3];
        p.model.setAnim(a.slice(4));
      });
      this.realPhase = s.ph;
      this.recordFrame();
    }
    this.render(dt, dt);
  }
}
