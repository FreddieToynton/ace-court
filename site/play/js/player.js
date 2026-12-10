// Stylised 3D tennis player with procedural run + swing animation.
import * as THREE from '../vendor/three.module.js';

export const COSMETIC_COLORS = {
  headband: { white: 0xffffff, navy: 0x1d2b5a, red: 0xc8323c, gold: 0xe0b23c, purple: 0x6a3d9a, mint: 0x5fd0a8, black: 0x111111, neon: 0xc6ff3a },
  racket:   { classic: 0x222222, white: 0xf2f2f2, red: 0xc8323c, blue: 0x2a62c9, gold: 0xd4a62a, purple: 0x7a3fb0, neon: 0xc6ff3a, chrome: 0xc0c6cc },
  shoes:    { white: 0xffffff, grey: 0x9aa0a6, navy: 0x1d2b5a, red: 0xc8323c, gold: 0xd4a62a, neon: 0xc6ff3a },
  trim:     { green: 0x1f6b3a, purple: 0x5a3480, navy: 0x1d2b5a, red: 0xb32834, gold: 0xc9a227, sky: 0x6ab7e8, black: 0x111111 },
};

const mat = (c, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

export class PlayerModel {
  constructor(look = {}) {
    this.root = new THREE.Group();
    const skin = mat(look.skin ?? 0xe7b48f, 0.6);
    const white = mat(0xf7f7f4, 0.8);
    this.mHeadband = mat(0xffffff, 0.6);
    this.mRacket = mat(0x222222, 0.35, 0.4);
    this.mShoes = mat(0xffffff, 0.6);
    this.mTrim = mat(0x1f6b3a, 0.7);
    const hair = mat(look.hair ?? 0x3b2a1a, 0.9);

    const cap = (r, l, m) => { const g = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m); g.castShadow = true; return g; };

    this.hips = new THREE.Group(); this.hips.position.y = 0.95; this.root.add(this.hips);
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.28, 12), white); shorts.position.y = -0.05; shorts.castShadow = true; this.hips.add(shorts);
    const shortsTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.192, 0.192, 0.03, 12), this.mTrim); shortsTrim.position.y = -0.18; this.hips.add(shortsTrim);

    this.chest = new THREE.Group(); this.chest.position.y = 0.08; this.hips.add(this.chest);
    const torso = cap(0.175, 0.34, white); torso.position.y = 0.3; torso.scale.set(1.1, 1, 0.75); this.chest.add(torso);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 14), this.mTrim); collar.rotation.x = Math.PI / 2; collar.position.y = 0.56; this.chest.add(collar);
    const neck = cap(0.055, 0.06, skin); neck.position.y = 0.6; this.chest.add(neck);
    this.head = new THREE.Group(); this.head.position.y = 0.76; this.chest.add(this.head);
    const headM = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), skin); headM.scale.set(0.92, 1.06, 1); headM.castShadow = true; this.head.add(headM);
    const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair); hairM.position.y = 0.012; hairM.rotation.x = -0.25; this.head.add(hairM);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.02, 6, 20), this.mHeadband); band.rotation.x = Math.PI / 2 + 0.12; band.position.y = 0.03; this.head.add(band);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skin); nose.position.set(0, -0.01, 0.11); this.head.add(nose);

    const arm = (side) => {
      const sh = new THREE.Group(); sh.position.set(side * 0.24, 0.47, 0); this.chest.add(sh);
      const sleeve = cap(0.07, 0.08, white); sleeve.position.y = -0.06; sh.add(sleeve);
      const upper = cap(0.052, 0.2, skin); upper.position.y = -0.17; sh.add(upper);
      const elbow = new THREE.Group(); elbow.position.y = -0.3; sh.add(elbow);
      const fore = cap(0.045, 0.2, skin); fore.position.y = -0.12; elbow.add(fore);
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), this.mHeadband); wrist.position.y = -0.2; elbow.add(wrist);
      const hand = new THREE.Group(); hand.position.y = -0.26; elbow.add(hand);
      const handM = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skin); hand.add(handM);
      return { sh, elbow, hand };
    };
    this.armR = arm(-1);
    this.armL = arm(1);

    // racket in right hand
    this.racket = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.26, 8), mat(0x2b2b2b, 0.9)); handle.position.y = -0.1; this.racket.add(handle);
    const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), this.mRacket); throat.position.y = -0.27; this.racket.add(throat);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 8, 28), this.mRacket); frame.scale.set(0.8, 1.05, 1); frame.position.y = -0.46; frame.castShadow = true; this.racket.add(frame);
    const strings = new THREE.Mesh(new THREE.CircleGeometry(0.125, 20), new THREE.MeshStandardMaterial({ color: 0xf2f0e6, transparent: true, opacity: 0.45, side: THREE.DoubleSide })); strings.scale.set(0.8, 1.05, 1); strings.position.y = -0.46; this.racket.add(strings);
    this.armR.hand.add(this.racket);

    const leg = (side) => {
      const hip = new THREE.Group(); hip.position.set(side * 0.1, -0.12, 0); this.hips.add(hip);
      const thigh = cap(0.075, 0.3, skin); thigh.position.y = -0.2; hip.add(thigh);
      const knee = new THREE.Group(); knee.position.y = -0.4; hip.add(knee);
      const shin = cap(0.06, 0.3, skin); shin.position.y = -0.18; knee.add(shin);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.1, 8), white); sock.position.y = -0.33; knee.add(sock);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.26), this.mShoes); shoe.position.set(0, -0.42, 0.05); shoe.castShadow = true; knee.add(shoe);
      return { hip, knee };
    };
    this.legL = leg(1);
    this.legR = leg(-1);

    this.phase = 0;
    this.swing = null; // {type, t, dur}
    this.toss = 0;
    this.celebrate = 0;
    this.setLook(look);
  }

  setLook(look = {}) {
    const C = COSMETIC_COLORS;
    if (look.headband) this.mHeadband.color.setHex(C.headband[look.headband] ?? 0xffffff);
    if (look.racket) this.mRacket.color.setHex(C.racket[look.racket] ?? 0x222222);
    if (look.shoes) this.mShoes.color.setHex(C.shoes[look.shoes] ?? 0xffffff);
    if (look.trim) this.mTrim.color.setHex(C.trim[look.trim] ?? 0x1f6b3a);
    this.mRacket.metalness = look.racket === 'chrome' || look.racket === 'gold' ? 0.9 : 0.4;
  }

  startSwing(type, dur = 0.5) { this.swing = { type, t: 0, dur }; }
  // jump forward to the contact frame (used when the ball is struck)
  contact() { if (this.swing && this.swing.t < 0.45) this.swing.t = 0.45; }

  // snapshot / restore for replays + network
  getAnim() { return [this.phase, this.swing ? ['fh', 'bh', 'serve', 'smash'].indexOf(this.swing.type) : -1, this.swing ? this.swing.t : 0, this.toss, this.celebrate]; }
  setAnim(a) {
    this.phase = a[0];
    this.swing = a[1] >= 0 ? { type: ['fh', 'bh', 'serve', 'smash'][a[1]], t: a[2], dur: 1 } : null;
    this.toss = a[3]; this.celebrate = a[4];
  }

  update(dt, speed, advance = true) {
    if (advance) {
      this.phase += dt * (4 + speed * 2.2);
      if (this.swing) { this.swing.t += dt / this.swing.dur; if (this.swing.t >= 1) this.swing = null; }
      this.celebrate = Math.max(0, this.celebrate - dt * 0.5);
    }
    const run = Math.min(1, speed / 5);
    const s = Math.sin(this.phase);
    // legs
    this.legL.hip.rotation.x = s * 0.8 * run - 0.25 * (1 - run);
    this.legR.hip.rotation.x = -s * 0.8 * run - 0.25 * (1 - run);
    this.legL.knee.rotation.x = (Math.max(0, -s) * 1.1 * run) + 0.45 * (1 - run);
    this.legR.knee.rotation.x = (Math.max(0, s) * 1.1 * run) + 0.45 * (1 - run);
    this.legL.hip.rotation.z = 0.12 * (1 - run); this.legR.hip.rotation.z = -0.12 * (1 - run);
    this.hips.position.y = 0.95 - 0.09 * (1 - run) + Math.abs(Math.cos(this.phase)) * 0.04 * run;
    this.hips.rotation.x = 0.18 * run + 0.12 * (1 - run);

    // defaults: ready position
    const R = this.armR, L = this.armL;
    let chestY = 0, shRx = -0.55, shRz = -0.35, elR = -0.9, shLx = -0.6, shLz = 0.35, elL = -1.0, wrist = 1.2;
    shRx += -s * 0.5 * run; shLx += s * 0.5 * run;

    const sw = this.swing;
    if (sw) {
      const t = sw.t;
      const ease = (a, b, k) => a + (b - a) * (k < 0 ? 0 : k > 1 ? 1 : k);
      if (sw.type === 'fh') {
        const back = Math.min(1, t / 0.4), fwd = Math.max(0, (t - 0.4) / 0.6);
        chestY = ease(ease(0, -1.4, back), 1.3, fwd);
        shRx = ease(-0.3, -1.4, fwd); shRz = -1.35; elR = ease(-0.3, -1.4, fwd); wrist = ease(1.6, 0.4, fwd);
        shLx = -1.3; shLz = ease(1.0, 0.3, fwd);
      } else if (sw.type === 'bh') {
        const back = Math.min(1, t / 0.4), fwd = Math.max(0, (t - 0.4) / 0.6);
        chestY = ease(ease(0, 1.5, back), -1.2, fwd);
        shRx = ease(-0.5, -1.5, fwd); shRz = ease(0.9, -0.6, fwd); elR = -0.25; wrist = ease(1.7, 0.3, fwd);
        shLx = ease(-1.0, -1.2, fwd); shLz = ease(-0.6, 0.6, fwd); elL = -1.2;
      } else {
        // serve / smash: arm loops overhead
        const up = Math.min(1, t / 0.45), fwd = Math.max(0, (t - 0.45) / 0.55);
        chestY = ease(ease(0, -0.9, up), 0.6, fwd);
        shRx = ease(ease(-0.3, -2.7, up), -5.6, fwd) ; shRz = -0.25; elR = ease(ease(-0.4, -1.9, up), -0.2, fwd); wrist = ease(1.0, 0.6, fwd);
        shLx = ease(-3.0 * up, -0.6, fwd); shLz = 0.2; elL = -0.2;
      }
    } else if (this.toss > 0) {
      shLx = -3.0 * Math.min(1, this.toss * 3); elL = -0.1; shRx = -1.2; shRz = -0.4; elR = -1.6; chestY = -0.5;
    }
    if (this.celebrate > 0 && !sw) {
      const c = Math.min(1, this.celebrate * 2);
      shRx = -2.9 * c + shRx * (1 - c); elR = -0.3; shLx = -2.9 * c + shLx * (1 - c); elL = -0.3;
      this.hips.position.y += Math.abs(Math.sin(this.celebrate * 14)) * 0.15 * c;
    }
    this.chest.rotation.y = chestY;
    R.sh.rotation.set(shRx, 0, shRz); R.elbow.rotation.x = elR;
    L.sh.rotation.set(shLx, 0, shLz); L.elbow.rotation.x = elL;
    R.hand.rotation.x = wrist;
    this.head.rotation.y = -chestY * 0.6;
  }
}
