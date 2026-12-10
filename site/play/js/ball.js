// Ball physics: constant-acceleration flight (gravity + spin), grass bounces, net contact,
// plus an exact launch solver so shots land where they are aimed.
import * as THREE from '../vendor/three.module.js';
import { GRAVITY, BALL_R, netHeight, COURT } from './config.js';

export const spinAccel = (spin) => GRAVITY + spin * 5.5; // topspin dips, slice floats

export class Ball {
  constructor(scene) {
    this.pos = new THREE.Vector3(0, 1, 0);
    this.vel = new THREE.Vector3();
    this.spin = 0;
    this.active = false;
    this.held = true; // waiting for serve toss
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xe4ff3a, emissive: 0x4a5a00, roughness: 0.55 })
    );
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    // blob shadow for depth readability
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);
    // motion trail
    this.trailN = 22;
    this.trailPts = new Float32Array(this.trailN * 3);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPts, 3));
    this.trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xf4ff9a, transparent: true, opacity: 0.55 }));
    this.trail.frustumCulled = false;
    scene.add(this.trail);
    this.trailColor = new THREE.Color(0xf4ff9a);
  }

  // Advance physics; returns list of events: {type:'bounce', pos} / {type:'net'}
  step(dt) {
    const ev = [];
    if (!this.active) return ev;
    const prevZ = this.pos.z;
    this.vel.y -= spinAccel(this.spin) * dt;
    this.pos.addScaledVector(this.vel, dt);
    // net
    if (Math.sign(prevZ) !== Math.sign(this.pos.z) && prevZ !== 0 && Math.abs(this.pos.x) < COURT.postX + 0.1) {
      if (this.pos.y < netHeight(this.pos.x) + BALL_R) {
        this.pos.z = Math.sign(prevZ) * 0.08;
        this.vel.z *= -0.12; this.vel.x *= 0.3; this.vel.y = Math.min(this.vel.y, 0) * 0.3;
        this.spin = 0;
        ev.push({ type: 'net' });
      }
    }
    if (this.pos.y < BALL_R) {
      this.pos.y = BALL_R;
      if (this.vel.y < 0) {
        const s = this.spin;
        const e = s > 0.3 ? 0.70 : s < -0.3 ? 0.52 : 0.62; // grass: low, skiddy bounces
        const fric = s > 0.3 ? 0.80 : s < -0.3 ? 0.72 : 0.76;
        const impact = -this.vel.y;
        this.vel.y = impact * e;
        this.vel.x *= fric; this.vel.z *= fric;
        if (s > 0.3) { this.vel.z *= 1.06; } // topspin kick
        this.spin *= 0.35;
        if (impact > 1.2) ev.push({ type: 'bounce', pos: this.pos.clone(), impact });
        if (this.vel.y < 0.6) { this.vel.y = 0; this.vel.multiplyScalar(0.985); }
      }
    }
    return ev;
  }

  updateVisual(trailOn = true) {
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.x += this.vel.z * 0.02; this.mesh.rotation.z -= this.vel.x * 0.02;
    this.shadow.position.set(this.pos.x, 0.008, this.pos.z);
    const h = Math.max(0, this.pos.y);
    this.shadow.scale.setScalar(1 + h * 0.25);
    this.shadow.material.opacity = Math.max(0.15, 1 - h * 0.18);
    // shift trail
    const p = this.trailPts;
    p.copyWithin(3, 0, (this.trailN - 1) * 3);
    p[0] = this.pos.x; p[1] = this.pos.y; p[2] = this.pos.z;
    if (!trailOn || this.held) for (let i = 3; i < p.length; i += 3) { p[i] = p[0]; p[i + 1] = p[1]; p[i + 2] = p[2]; }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.material.color.copy(this.trailColor);
  }

  setTrailColor(hex) { this.trailColor.set(hex); }
}

// Solve launch velocity from p to land at target (x,z) in time T, rising T until it clears the net.
export function solveShot(p, tx, tz, T, spin, netMargin = 0.25) {
  const g = spinAccel(spin);
  let v;
  for (let i = 0; i < 30; i++) {
    const vx = (tx - p.x) / T, vz = (tz - p.z) / T;
    const vy = (BALL_R - p.y + 0.5 * g * T * T) / T;
    v = new THREE.Vector3(vx, vy, vz);
    // clearance check at the net plane
    const tn = -p.z / vz;
    if (tn > 0 && tn < T) {
      const y = p.y + vy * tn - 0.5 * g * tn * tn;
      const xn = p.x + vx * tn;
      if (y < netHeight(xn) + netMargin) { T *= 1.07; continue; }
    }
    break;
  }
  return v;
}

// Predict where the ball will be over time (for AI + hit assist). Ignores the net.
export function predict(pos, vel, spin, maxT = 3, dt = 1 / 60) {
  const out = [];
  const p = pos.clone(), v = vel.clone();
  let s = spin, bounces = 0;
  for (let t = 0; t < maxT; t += dt) {
    v.y -= spinAccel(s) * dt;
    p.addScaledVector(v, dt);
    if (p.y < BALL_R && v.y < 0) {
      p.y = BALL_R;
      const e = s > 0.3 ? 0.70 : s < -0.3 ? 0.52 : 0.62;
      const fric = s > 0.3 ? 0.80 : s < -0.3 ? 0.72 : 0.76;
      v.y = -v.y * e; v.x *= fric; v.z *= fric; if (s > 0.3) v.z *= 1.06; s *= 0.35; bounces++;
    }
    out.push({ t, p: p.clone(), bounces });
  }
  return out;
}
