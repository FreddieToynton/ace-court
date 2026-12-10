// Ace Court: boot, render loop, input, menus, progression and online/LAN lobby.
import * as THREE from '../vendor/three.module.js';
import { Stadium } from './stadium.js';
import { Game } from './game.js';
import { Audio } from './audio.js';
import { Save, REWARDS, CAREER, ROUND_NAMES, xpForLevel, MAX_LEVEL, TRAILS } from './save.js';
import { COSMETIC_COLORS } from './player.js';
import { DIFFICULTY } from './config.js';

const $ = (id) => document.getElementById(id);
const desktop = window.desktop || null;
const save = new Save();
const audio = new Audio();
audio.enabled = save.data.settings.sound;

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 900);
const stadium = new Stadium(scene);
function applyQuality() {
  const hi = save.data.settings.quality !== 'low';
  renderer.setPixelRatio(hi ? Math.min(window.devicePixelRatio, 2) : 1);
  stadium.sun.shadow.mapSize.set(hi ? 4096 : 1536, hi ? 4096 : 1536);
  if (stadium.sun.shadow.map) { stadium.sun.shadow.map.dispose(); stadium.sun.shadow.map = null; }
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

const ui = {};
const game = new Game({ scene, camera, stadium, audio, ui });
window.__ace = { game, save };

// ---------- input ----------
const keys = new Set();
let pendingShots = [], pendingServe = false;
const SHOT_KEYS = { KeyJ: 'drive', KeyK: 'topspin', KeyL: 'slice', KeyI: 'lob', KeyU: 'drop' };
let inMatch = false;

window.addEventListener('keydown', (e) => {
  audio.init(); audio.resume();
  if (e.repeat) return;
  keys.add(e.code);
  if (!inMatch) {
    if (e.code === 'Escape' && !$('panel').classList.contains('hidden')) showMenu();
    return;
  }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (game.phase === 'intro' && (e.code === 'Space' || e.code === 'Enter')) { game.introT = 99; return; }
  if (game.phase === 'replay' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyR')) { game.skipReplay(); return; }
  if (game.phase === 'matchOver') return;
  if (e.code === 'Escape') { togglePause(); return; }
  if (game.paused) return;
  if (SHOT_KEYS[e.code]) pendingShots.push(SHOT_KEYS[e.code]);
  if (e.code === 'Space') pendingServe = true;
  if (e.code === 'KeyR') game.instantReplay();
  if (e.code === 'KeyC') game.toggleCamera();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('pointerdown', () => { audio.init(); audio.resume(); });
document.addEventListener('visibilitychange', () => {
  if (!audio.ctx) return;
  if (document.hidden) audio.ctx.suspend(); else audio.ctx.resume();
});

function readInput() {
  const l = keys.has('KeyA') || keys.has('ArrowLeft'), r = keys.has('KeyD') || keys.has('ArrowRight');
  const u = keys.has('KeyW') || keys.has('ArrowUp'), d = keys.has('KeyS') || keys.has('ArrowDown');
  const inp = { mx: (r ? 1 : 0) - (l ? 1 : 0), mz: (d ? 1 : 0) - (u ? 1 : 0), shots: pendingShots, serve: pendingServe };
  pendingShots = []; pendingServe = false;
  return inp;
}

// ---------- HUD ----------
let callTimer = 0, shotTimer = 0;
function showCall(text, sub = '', small = false) {
  const el = $('call');
  el.querySelector('.main').textContent = text;
  el.querySelector('.sub').textContent = sub || '';
  el.classList.toggle('small', small);
  el.classList.add('show');
  clearTimeout(callTimer);
  callTimer = setTimeout(() => el.classList.remove('show'), small ? 900 : 1700);
}
function updateScorebug(sb) {
  for (let i = 0; i < 2; i++) {
    const row = $('sbRow' + i);
    row.querySelector('.nm').textContent = sb.names[i];
    row.querySelector('.g').textContent = sb.games[i];
    row.querySelector('.pt').textContent = sb.points[i];
    row.classList.toggle('serving', sb.server === i);
  }
  $('sbTitle').textContent = sb.tb ? 'TIE-BREAK' : sb.serveNum === 2 ? 'CENTRE COURT · 2ND SERVE' : 'CENTRE COURT';
}
function toast(head, body) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<div class="h"></div><div class="b"></div>`;
  t.querySelector('.h').textContent = head; t.querySelector('.b').textContent = body;
  $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), 3800);
  setTimeout(() => t.remove(), 4300);
}

// ---------- progression during a match ----------
let matchXp = [];
function giveXp(amount, reason) {
  matchXp.push([reason, amount]);
  const ups = save.addXp(amount);
  for (const u of ups) toast(`Level ${u.level}!`, u.reward ? `Unlocked: ${u.reward.name}` : 'Level up');
  refreshProfile();
}
function challenge(id, n = 1, abs = false) {
  for (const c of save.progress(id, n, abs)) { toast('Challenge complete', `${c.text} · +${c.xp} XP`); giveXp(c.xp, 'Challenge: ' + c.text); }
}

game.onEvent = (ev) => {
  switch (ev.k) {
    case 'score': updateScorebug(ev.sb); break;
    case 'call': if (ev.text) showCall(ev.text, ev.sub, ev.small); if (ev.big || ev.text === 'ACE!' || ev.text === 'WINNER!') stadium.setExcitement(0.9); break;
    case 'speed': $('sbSpeed').textContent = `SERVE ${ev.v} KM/H`; break;
    case 'shot': {
      if (ev.who !== game.localIndex) break;
      const el = $('shotLabel');
      const qw = ev.q > 0.85 ? 'Perfect' : ev.q > 0.6 ? 'Good' : ev.q > 0.35 ? 'Late' : 'Stretched';
      el.textContent = `${ev.shot} · ${qw}`;
      el.classList.add('show'); clearTimeout(shotTimer); shotTimer = setTimeout(() => el.classList.remove('show'), 900);
      break;
    }
    case 'replay-start': $('letterbox').classList.add('on'); $('prompt').textContent = 'Space to skip replay'; break;
    case 'replay-end': $('letterbox').classList.remove('on'); break;
    case 'intro-done': $('intro-title').classList.add('hidden'); break;
    case 'stat': onStat(ev); break;
    case 'over': onMatchOver(ev); break;
  }
};

function onStat(ev) {
  if (ev.who !== game.localIndex) return;
  const st = save.data.stats;
  switch (ev.type) {
    case 'point': st.points++; giveXp(15, 'Points won'); challenge('points'); break;
    case 'ace': st.aces++; giveXp(40, 'Aces'); challenge('aces'); break;
    case 'winner': st.winners++; giveXp(30, 'Winners'); challenge('winners'); break;
    case 'drop': challenge('drops'); break;
    case 'lob': challenge('lobs'); break;
    case 'volley': challenge('volleys'); break;
    case 'game': giveXp(60, 'Games won'); challenge('games'); break;
    case 'love': challenge('love'); break;
    case 'rally': st.longestRally = Math.max(st.longestRally, ev.n); challenge('rally', ev.n, true); break;
  }
  save.persist();
}

// ---------- match flow ----------
let currentMatch = null;
function playerLook() {
  const e = save.data.equipped;
  return { headband: e.headband, racket: e.racket, shoes: e.shoes, trim: e.trim, skin: 0xe7b48f, hair: 0x3b2a1a };
}
function trailColor() { const t = TRAILS[save.data.equipped.trail] || TRAILS.classic; return t; }

function startMatch(cfg) {
  currentMatch = cfg;
  matchXp = [];
  inMatch = true;
  hideAllScreens();
  $('hud').classList.remove('hidden');
  $('letterbox').classList.remove('on');
  $('sbSpeed').textContent = '';
  $('intro-title').classList.remove('hidden');
  $('introVs').textContent = `${cfg.names[0]}  v  ${cfg.names[1]}`;
  $('introRound').textContent = cfg.roundName || (cfg.mode === 'quick' ? `Quick Match · ${DIFFICULTY[cfg.difficulty].name}` : 'Friend Match');
  game.start({ ...cfg, trail: trailColor(), autoReplay: save.data.settings.autoReplay !== false });
  audio.applause(0.8, 3);
}

function startCareer(i) {
  const o = CAREER[i];
  startMatch({ mode: 'career', careerIndex: i, names: [save.data.name, o.name], looks: [playerLook(), o.look], difficulty: o.diff, games: o.games, roundName: ROUND_NAMES[i] });
}
function startQuick(diff, games) {
  const looks = ['white', 'navy', 'red', 'gold', 'purple'];
  startMatch({ mode: 'quick', names: [save.data.name, ['Rookie Rob', 'Club Carla', 'County Kai', 'Tour Tomas', 'Legend Leo'][diff]], looks: [playerLook(), { headband: looks[diff], racket: 'classic', trim: 'navy', skin: 0xd9a27a, hair: 0x221100 }], difficulty: diff, games });
}

function onMatchOver(ev) {
  const me = game.localIndex, won = ev.winner === me;
  const st = save.data.stats;
  st.matches++;
  if (won) st.wins++;
  giveXp(150, 'Match played');
  let stars = 0;
  if (won) {
    giveXp(400, 'Victory');
    challenge('matches');
    if (currentMatch.mode === 'career') {
      const i = currentMatch.careerIndex;
      const oppGames = ev.score.games[1 - me];
      stars = 1 + (oppGames <= Math.floor(game.gamesToWin / 2) ? 1 : 0) + (oppGames === 0 || ev.stats[me].aces >= 3 ? 1 : 0);
      const c = save.data.career;
      const prev = c.stars[i];
      c.stars[i] = Math.max(prev, stars);
      if (stars > prev) giveXp((stars - prev) * 150, 'Career stars');
      if (i + 1 > c.unlocked && i + 1 < CAREER.length) c.unlocked = i + 1;
      if (i === CAREER.length - 1) { c.titles++; giveXp(2000, 'CHAMPION!'); }
      if (prev === 0) giveXp(250 + i * 60, `Beat ${CAREER[i].name}`);
    }
  }
  save.persist();
  setTimeout(() => showResults(ev, won, stars), 3500);
}

function showResults(ev, won, stars) {
  if (!inMatch) return;
  const me = game.localIndex, s = ev.score;
  const total = matchXp.reduce((a, b) => a + b[1], 0);
  const grouped = {};
  for (const [r, a] of matchXp) grouped[r] = (grouped[r] || 0) + a;
  const isCareer = currentMatch.mode === 'career';
  const nextAvail = isCareer && won && currentMatch.careerIndex + 1 < CAREER.length;
  $('resultsBody').innerHTML = `
    <h2>${won ? (isCareer && currentMatch.careerIndex === CAREER.length - 1 ? '🏆 CHAMPION!' : 'Victory') : 'Defeat'}</h2>
    ${isCareer && won ? `<div class="res-stars">${'★'.repeat(stars)}<span style="opacity:.2">${'★'.repeat(3 - stars)}</span></div>` : ''}
    <div class="res-score">${s.games[me]} – ${s.games[1 - me]}</div>
    <div class="res-stats">
      <span class="h"></span><span class="h">YOU</span><span class="h">OPP</span>
      <span>Points won</span><b>${ev.stats[me].points}</b><b>${ev.stats[1 - me].points}</b>
      <span>Aces</span><b>${ev.stats[me].aces}</b><b>${ev.stats[1 - me].aces}</b>
      <span>Winners</span><b>${ev.stats[me].winners}</b><b>${ev.stats[1 - me].winners}</b>
    </div>
    <div class="xp-lines">${Object.entries(grouped).map(([r, a]) => `<div><span>${esc(r)}</span><b>+${a} XP</b></div>`).join('')}<div style="border-top:1px solid rgba(255,255,255,.15);margin-top:6px;padding-top:6px"><span>Total</span><b>+${total} XP</b></div></div>
    ${nextAvail ? `<button id="resNext">Next round: ${esc(CAREER[currentMatch.careerIndex + 1].name)}</button>` : ''}
    ${!won && currentMatch.mode !== 'guest' && currentMatch.mode !== 'host' ? '<button id="resRetry">Rematch</button>' : ''}
    <button id="resMenu" class="ghost">Back to menu</button>`;
  $('results').classList.remove('hidden');
  if ($('resNext')) $('resNext').onclick = () => startCareer(currentMatch.careerIndex + 1);
  if ($('resRetry')) $('resRetry').onclick = () => startMatch(currentMatch);
  $('resMenu').onclick = () => quitToMenu();
}

function togglePause() {
  game.paused = !game.paused;
  $('pause').classList.toggle('hidden', !game.paused);
}
$('resumeBtn').onclick = () => togglePause();
$('camBtn').onclick = () => { game.toggleCamera(); togglePause(); };
$('forfeitBtn').onclick = () => { game.paused = false; quitToMenu(); };

function quitToMenu() {
  inMatch = false;
  if (lan.active) lan.close();
  $('pause').classList.add('hidden');
  $('results').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('intro-title').classList.add('hidden');
  $('letterbox').classList.remove('on');
  game.paused = false;
  startDemo();
  showMenu();
}

// ---------- menus ----------
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function hideAllScreens() { for (const id of ['menu', 'panel', 'pause', 'results']) $(id).classList.add('hidden'); }
function showMenu() {
  hideAllScreens();
  $('menu').classList.remove('hidden');
  if (game.isDemo) game.camMode = 'orbit';
  refreshProfile();
}
function refreshProfile() {
  const d = save.data;
  $('lvlBadge').textContent = d.level;
  $('profName').textContent = d.name;
  const need = xpForLevel(d.level);
  $('xpFill').style.width = d.level >= MAX_LEVEL ? '100%' : `${(d.xp / need) * 100}%`;
  $('xpText').textContent = d.level >= MAX_LEVEL ? 'MAX LEVEL' : `${d.xp} / ${need} XP · Level ${d.level + 1} next`;
  const hl = $('hudLevel');
  if (hl.dataset.lvl && +hl.dataset.lvl < d.level) { hl.classList.remove('pop'); void hl.offsetWidth; hl.classList.add('pop'); }
  hl.dataset.lvl = d.level;
  $('hudLvlNum').textContent = d.level;
  $('hudXpFill').style.width = d.level >= MAX_LEVEL ? '100%' : `${(d.xp / need) * 100}%`;
  $('hudXpText').textContent = d.level >= MAX_LEVEL ? 'MAX' : `${d.xp} / ${need} XP`;
}
function panel(title, html, onMount) {
  hideAllScreens();
  $('panel').classList.remove('hidden');
  $('panelTitle').textContent = title;
  $('panelBody').innerHTML = html;
  if (onMount) onMount($('panelBody'));
}
$('backBtn').onclick = () => { if (game.isDemo) game.camMode = 'orbit'; if (lan.active && !inMatch) lan.close(); showMenu(); };
$('profileBtn').onclick = () => openScreen('pass');
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { audio.init(); audio.ui(); openScreen(b.dataset.go); }));
if (desktop) { $('quitBtn').classList.remove('hidden'); $('quitBtn').onclick = () => desktop.quit(); }

const swatchColor = (slot, id) => slot === 'trail' ? (TRAILS[id] === 'rainbow' ? 'linear-gradient(90deg,red,orange,yellow,lime,cyan,violet)' : TRAILS[id]) : '#' + COSMETIC_COLORS[slot][id].toString(16).padStart(6, '0');

function openScreen(name) {
  const d = save.data;
  if (name === 'career') {
    const c = d.career;
    panel('Career · The Grass Championships', `
      <p class="note">Beat each opponent to unlock the next round. Earn up to 3 stars per match: win, win convincingly, and win dominantly (bagel or 3+ aces). Titles won: <b>${c.titles}</b></p>
      <div class="grid">${CAREER.map((o, i) => `
        <div class="card ${i <= c.unlocked ? 'clickable' : 'locked'} ${i === CAREER.length - 1 ? 'final' : ''}" data-i="${i}">
          ${i > c.unlocked ? '<span class="lock">🔒</span>' : ''}
          <div class="round">${ROUND_NAMES[i]}</div>
          <div class="nm">${esc(o.name)}</div>
          <div class="meta">${o.country} · ${o.style}</div>
          <div class="meta">${DIFFICULTY[o.diff].name} · first to ${o.games} games</div>
          <div class="stars">${[0, 1, 2].map((k) => `<span class="${k < c.stars[i] ? '' : 'off'}">★</span>`).join('')}</div>
        </div>`).join('')}</div>`, (el) => {
      el.querySelectorAll('.card.clickable').forEach((cd) => cd.onclick = () => startCareer(+cd.dataset.i));
    });
  } else if (name === 'quick') {
    let diff = d.settings.difficulty ?? 1, games = d.settings.games ?? 3;
    const render = () => panel('Quick Match', `
      <div class="label">Opponent</div>
      <div class="opts">${DIFFICULTY.map((x, i) => `<button class="opt ${i === diff ? 'on' : ''}" data-d="${i}">${x.name}</button>`).join('')}</div>
      <div class="label">Match length</div>
      <div class="opts">${[2, 3, 4, 6].map((g) => `<button class="opt ${g === games ? 'on' : ''}" data-g="${g}">First to ${g} games</button>`).join('')}</div>
      <button class="btn" id="qPlay">Play match</button>`, (el) => {
      el.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { diff = +b.dataset.d; render(); });
      el.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { games = +b.dataset.g; render(); });
      $('qPlay').onclick = () => { d.settings.difficulty = diff; d.settings.games = games; save.persist(); startQuick(diff, games); };
    });
    render();
  } else if (name === 'locker') {
    game.camMode = 'locker';
    const slots = [['headband', 'Headband'], ['racket', 'Racket'], ['shoes', 'Shoes'], ['trim', 'Kit trim'], ['trail', 'Ball trail']];
    const render = () => panel('Locker Room', `
      <p class="note">All-white kit is tradition here, but you can personalise the details. Unlock more by levelling up the Season Pass.</p>
      ${slots.map(([slot, label]) => {
        const all = slot === 'trail' ? Object.keys(TRAILS) : Object.keys(COSMETIC_COLORS[slot]);
        return `<div class="slot"><div class="label">${label}</div><div class="swatches">${all.map((id) => {
          const owned = d.owned[slot].includes(id);
          const lvl = Object.entries(REWARDS).find(([, r]) => r.slot === slot && r.id === id)?.[0];
          return `<div class="sw ${owned ? '' : 'locked'} ${d.equipped[slot] === id ? 'on' : ''}" data-s="${slot}" data-id="${id}" title="${owned ? id : 'Unlocks at level ' + lvl}" style="background:${swatchColor(slot, id)}">${owned ? '' : 'LV ' + (lvl || '?')}</div>`;
        }).join('')}</div></div>`;
      }).join('')}
      <div class="label">Player name</div>
      <div class="opts"><input class="txt" id="nameIn" maxlength="14" value="${esc(d.name)}"/><button class="btn alt" id="nameSave">Save name</button></div>`, (el) => {
      el.querySelectorAll('.sw:not(.locked)').forEach((s) => s.onclick = () => { save.equip(s.dataset.s, s.dataset.id); game.players[0].model.setLook(playerLook()); audio.ui(); render(); });
      $('nameSave').onclick = () => { d.name = ($('nameIn').value.trim() || 'You').slice(0, 14); save.persist(); refreshProfile(); toast('Saved', 'Name updated'); };
    });
    render();
  } else if (name === 'pass') {
    const tiers = [];
    for (let l = 1; l <= MAX_LEVEL; l++) {
      const r = REWARDS[l];
      if (!r && l % 5 && l !== 1 && l !== d.level) continue;
      tiers.push(`<div class="tier ${l <= d.level ? 'got' : ''} ${l === d.level ? 'cur' : ''}"><div class="n">${l}</div>${r ? `<div class="chip" style="background:${swatchColor(r.slot, r.id)}"></div><div class="r">${esc(r.name)}</div>` : `<div class="r" style="opacity:.6">${l === 1 ? 'Start' : 'Milestone'}</div>`}</div>`);
    }
    panel('Season Pass', `
      <p class="note">Level <b>${d.level}</b> · ${d.xp} / ${xpForLevel(d.level)} XP to next level · Lifetime XP ${d.totalXp.toLocaleString()}<br/>
      Earn XP from every point, ace, winner, game, match, career star and daily challenge.</p>
      <div class="pass" id="passRow">${tiers.join('')}</div>
      <div class="label">Career stats</div>
      <p class="note">Matches ${d.stats.matches} · Wins ${d.stats.wins} · Points ${d.stats.points} · Aces ${d.stats.aces} · Winners ${d.stats.winners} · Longest rally ${d.stats.longestRally}</p>`, () => {
      const cur = document.querySelector('.tier.cur'); if (cur) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
    });
  } else if (name === 'challenges') {
    save.refreshChallenges();
    panel('Daily Challenges', `<p class="note">New challenges every day. Complete them in any mode for bonus XP.</p>
      ${d.challenges.list.map((c) => `<div class="chal ${c.done ? 'done' : ''}"><div class="top"><span>${c.done ? '✅ ' : ''}${esc(c.text)}</span><span>+${c.xp} XP</span></div><div class="bar"><div style="width:${(c.progress / c.goal) * 100}%"></div></div><div style="font-size:12px;opacity:.7;margin-top:6px">${c.progress} / ${c.goal}</div></div>`).join('')}`);
  } else if (name === 'settings') {
    const s = d.settings;
    const render = () => panel('Settings', `
      <div class="label">Sound effects</div><div class="opts"><button class="opt ${s.sound ? 'on' : ''}" data-k="sound" data-v="1">On</button><button class="opt ${!s.sound ? 'on' : ''}" data-k="sound" data-v="0">Off</button></div>
      <div class="label">Automatic slow-mo replays</div><div class="opts"><button class="opt ${s.autoReplay !== false ? 'on' : ''}" data-k="autoReplay" data-v="1">On</button><button class="opt ${s.autoReplay === false ? 'on' : ''}" data-k="autoReplay" data-v="0">Off</button></div>
      <div class="label">Graphics</div><div class="opts"><button class="opt ${s.quality !== 'low' ? 'on' : ''}" data-k="quality" data-v="high">High</button><button class="opt ${s.quality === 'low' ? 'on' : ''}" data-k="quality" data-v="low">Performance</button>${desktop ? '<button class="opt" id="fsBtn">Toggle fullscreen</button>' : ''}</div>
      <div class="label">Controls</div>
      <div class="kbd" style="margin:10px 0 24px">
        <span><b>W A S D</b> / <b>Arrows</b></span><span>Move. Hold a direction while hitting to aim (left/right) and go deeper/shorter (up/down).</span>
        <span><b>J</b></span><span>Drive – fast and flat</span>
        <span><b>K</b></span><span>Topspin – heavy, dipping, kicks up</span>
        <span><b>L</b></span><span>Slice – low and skidding on grass</span>
        <span><b>I</b></span><span>Lob – over a net-rusher</span>
        <span><b>U</b></span><span>Drop shot – just over the net</span>
        <span><b>Space</b></span><span>Serve: tap to toss, tap again at the top. K = kick serve, L = slice serve</span>
        <span><b>R</b></span><span>Instant slow-mo replay of the last point</span>
        <span><b>C</b></span><span>Switch camera (broadcast / player)</span>
        <span><b>Esc</b></span><span>Pause</span>
      </div>
      <button class="btn alt" id="resetBtn">Reset all progress</button>`, (el) => {
      el.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
        const k = b.dataset.k; let v = b.dataset.v;
        s[k] = k === 'quality' ? v : v === '1';
        audio.enabled = s.sound;
        save.persist(); if (k === 'quality') applyQuality(); render();
      });
      if ($('fsBtn')) $('fsBtn').onclick = () => desktop.fullscreen();
      $('resetBtn').onclick = () => { if (confirm('Reset all levels, unlocks and career progress? This cannot be undone.')) { save.reset(); game.players[0].model.setLook(playerLook()); refreshProfile(); toast('Progress reset', 'Fresh start'); } };
    });
    render();
  } else if (name === 'lan') {
    openLan();
  }
}

// ---------- play a friend: online (join code) + LAN ----------
const lan = {
  link: null, peer: null, ws: null, conn: null, role: null, games: 3,
  get active() { return !!(this.link || this.peer); },
  close() {
    try { this.ws && this.ws.close(); } catch {}
    try { this.conn && this.conn.close(); } catch {}
    try { this.peer && this.peer.destroy(); } catch {}
    this.ws = this.conn = this.peer = this.link = null;
    clearTimeout(this.joinTimer);
    game.attachNet(null);
    if (desktop) desktop.stopHost();
  },
  lost() { if (inMatch && (game.mode === 'host' || game.mode === 'guest')) { toast('Match', 'Your friend disconnected'); quitToMenu(); } },
  setLink(send) { this.link = { send }; game.attachNet({ send }); },
  // LAN (desktop app): WebSocket relay in the Electron main process
  connect(url, onOpen) {
    this.close();
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = onOpen;
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.onMsg(m); };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.lost(); } };
    ws.onerror = () => toast('LAN', 'Could not connect');
    this.setLink((m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); });
  },
  // Online: peer-to-peer WebRTC, matched up by a short join code
  attachConn(conn) {
    this.conn = conn;
    conn.on('data', (m) => this.onMsg(m));
    conn.on('close', () => { if (this.conn === conn) { this.conn = null; this.lost(); } });
    this.setLink((m) => { if (conn.open) conn.send(m); });
  },
  makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += A[(Math.random() * A.length) | 0]; return c; },
  hostOnline(games, status) {
    this.close();
    if (!window.peerjs) { status('error', 'Online play could not load. Check your internet connection.'); return; }
    const code = this.makeCode();
    const peer = new window.peerjs.Peer('acecourt-' + code, { debug: 0 });
    this.peer = peer; this.role = 'host'; this.games = games;
    peer.on('open', () => status('code', code));
    peer.on('connection', (conn) => {
      if (this.conn) { conn.on('open', () => conn.close()); return; }
      conn.on('open', () => this.attachConn(conn));
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { this.hostOnline(games, status); return; }
      status('error', e.type === 'network' || e.type === 'server-error' ? 'Could not reach the match server. Check your internet connection.' : 'Something went wrong: ' + e.type);
    });
    peer.on('disconnected', () => { if (!this.conn && this.peer === peer) try { peer.reconnect(); } catch {} });
  },
  joinOnline(code, status) {
    this.close();
    if (!window.peerjs) { status('error', 'Online play could not load. Check your internet connection.'); return; }
    const peer = new window.peerjs.Peer({ debug: 0 });
    this.peer = peer; this.role = 'guest';
    this.joinTimer = setTimeout(() => { if (!this.conn) { status('error', 'Couldn\'t connect. Check the code, and that your friend is still on the Host screen.'); this.close(); } }, 15000);
    peer.on('open', () => {
      const conn = peer.connect('acecourt-' + code, { reliable: true, serialization: 'json' });
      conn.on('open', () => { clearTimeout(this.joinTimer); this.attachConn(conn); conn.send({ t: 'hello', name: save.data.name, look: playerLook() }); status('ok', 'Connected! Starting…'); });
    });
    peer.on('error', (e) => {
      clearTimeout(this.joinTimer);
      status('error', e.type === 'peer-unavailable' ? `No match found with code ${code}. Check the code and try again.` : e.type === 'network' || e.type === 'server-error' ? 'Could not reach the match server. Check your internet connection.' : 'Could not connect (' + e.type + ').');
      this.close();
    });
  },
  onMsg(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && this.role === 'host') {
      const name = String(m.name || 'Friend').slice(0, 14);
      const look = m.look && typeof m.look === 'object' ? m.look : {};
      const games = this.games || 3;
      const cfg = { mode: 'host', names: [save.data.name, name], looks: [playerLook(), look], games, difficulty: 1, roundName: 'Online Match' };
      this.link.send({ t: 'start', names: cfg.names, looks: cfg.looks, games });
      startMatch(cfg);
    } else if (m.t === 'start' && this.role === 'guest') {
      startMatch({ mode: 'guest', names: m.names, looks: m.looks, games: m.games, roundName: 'Online Match' });
    } else {
      game.onNet(m);
    }
  },
};

function openLan() {
  let games = 3;
  let status = { kind: '', text: '' };
  let found = null;
  const render = () => panel('Play a Friend', `
    <div class="label">Online · works anywhere</div>
    <p class="note">One of you hosts and gets a join code. Send it to your friend and they type it in. You'll each play from your own end of the court.</p>
    <div class="opts">${[2, 3, 4, 6].map((g) => `<button class="opt ${g === games ? 'on' : ''}" data-g="${g}">First to ${g}</button>`).join('')}<button class="btn" id="hostOnline">Host · get a code</button></div>
    ${status.kind === 'code' ? `<div class="joincode"><div class="label">Your join code</div><div class="code">${esc(status.text)}</div><div class="note">Waiting for your friend to join…</div></div>` : ''}
    <div class="opts" style="margin-top:6px"><input class="txt code-in" id="codeIn" maxlength="5" placeholder="Enter code e.g. K7QXM" autocomplete="off" spellcheck="false"/><button class="btn alt" id="joinOnline">Join</button></div>
    ${status.kind && status.kind !== 'code' ? `<p class="note" style="color:${status.kind === 'error' ? '#ff9b7a' : '#d8f03a'}">${esc(status.text)}</p>` : ''}
    ${desktop ? `
    <div class="label" style="margin-top:28px">LAN · same Wi-Fi, no internet needed</div>
    <div class="opts"><button class="btn alt" id="hostBtn">Host on LAN</button><button class="btn alt" id="scanBtn">Search network</button><input class="txt" id="ipIn" placeholder="or host IP e.g. 192.168.1.20"/><button class="btn alt" id="joinIp">Join</button></div>
    <div class="lan-list">${found === null ? '' : found.length ? found.map((f) => `<div class="lan-item"><span><b>${esc(f.name)}</b> · ${esc(f.ip)}</span><button class="btn" data-ip="${esc(f.ip)}">Join</button></div>`).join('') : '<div class="note">No LAN matches found. Make sure your friend pressed Host on LAN.</div>'}</div>` : ''}`, (el) => {
    const set = (kind, text) => { status = { kind, text }; if (!inMatch) render(); };
    el.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { games = +b.dataset.g; render(); });
    $('hostOnline').onclick = () => { set('ok', 'Creating a match…'); lan.hostOnline(games, set); };
    const codeIn = $('codeIn');
    codeIn.oninput = () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    const doJoin = () => { const c = codeIn.value.trim(); if (c.length !== 5) { set('error', 'Codes are 5 letters/numbers.'); return; } set('ok', `Joining ${c}…`); lan.joinOnline(c, set); };
    $('joinOnline').onclick = doJoin;
    codeIn.onkeydown = (e) => { if (e.key === 'Enter') doJoin(); };
    if (!desktop) return;
    $('hostBtn').onclick = async () => {
      const r = await desktop.host(`${save.data.name}'s match`);
      if (!r.ok) { set('error', `Could not host: ${r.error}`); return; }
      lan.connect(`ws://127.0.0.1:${r.port}`, () => {});
      lan.role = 'host'; lan.games = games;
      set('ok', `Hosting on LAN… your IP: ${r.ips.join(' / ') || 'unknown'}`);
    };
    $('scanBtn').onclick = async () => { set('ok', 'Searching…'); found = await desktop.discover(); set('', ''); };
    const join = (ip) => {
      set('ok', `Connecting to ${ip}…`);
      lan.connect(`ws://${ip}:47800`, () => lan.ws.send(JSON.stringify({ t: 'hello', name: save.data.name, look: playerLook() })));
      lan.role = 'guest';
    };
    $('joinIp').onclick = () => { const ip = $('ipIn').value.trim(); if (/^[\w.-]+$/.test(ip)) join(ip); };
    el.querySelectorAll('[data-ip]').forEach((b) => b.onclick = () => join(b.dataset.ip));
  });
  render();
}

// ---------- background demo ----------
function startDemo() {
  game.start({ mode: 'demo', names: ['Demo A', 'Demo B'], looks: [playerLook(), CAREER[8].look], difficulty: 3, demoDiff: 3, games: 99 });
}

// ---------- prompt text ----------
let lastPrompt = '';
function updatePrompt() {
  let p = '';
  if (inMatch && !game.paused) {
    const me = game.players[game.localIndex];
    const ph = game.isGuest ? game.realPhase : game.phase;
    if (game.phase === 'replay') p = 'Space to skip replay';
    else if (ph === 'serve' || ph === 'toss') {
      const srv = game.isGuest ? game.sb?.server : game.score.server;
      p = srv === game.localIndex ? (ph === 'serve' ? 'SPACE to toss · aim with A/D' : 'SPACE now to serve!') : 'Get ready to return';
    } else if (ph === 'pointOver') p = 'R for slow-mo replay';
  }
  if (p !== lastPrompt) { $('prompt').textContent = p; lastPrompt = p; }
}

// ---------- loop ----------
const clock = new THREE.Clock();
let t = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  if (inMatch && !game.paused) game.setLocalInput(readInput());
  else readInput();
  game.update(dt, t);
  stadium.update(dt, t);
  updatePrompt();
  renderer.render(scene, camera);
}

// ---------- installable app ----------
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; $('installBtn').classList.remove('hidden'); });
window.addEventListener('appinstalled', () => { $('installBtn').classList.add('hidden'); toast('Installed', 'Ace Court is in your Start menu / Dock'); });
$('installBtn').onclick = async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; $('installBtn').classList.add('hidden'); };

applyQuality();
startDemo();
showMenu();
frame();
setTimeout(() => { $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 700); }, 300);
