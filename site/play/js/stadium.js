// Builds the grass-court stadium: court, lines, net, stands, crowd, roof, scoreboard, sky.
import * as THREE from '../vendor/three.module.js';
import { COURT, netHeight } from './config.js';

const GREEN_DARK = 0x0f3d22;
const PURPLE = 0x4b2a6b;

function grassTexture() {
  const W = 1024, H = 2048; // maps x -12..12, z -22..22
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bands = 34;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = i % 2 ? '#3f8a35' : '#4a9a3c';
    g.fillRect(0, (i * H) / bands, W, H / bands + 1);
  }
  // speckle noise for blades
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    img.data[i] += n * 0.6; img.data[i + 1] += n; img.data[i + 2] += n * 0.4;
  }
  g.putImageData(img, 0, 0);
  const toPx = (x, z) => [((x + 12) / 24) * W, ((z + 22) / 44) * H];
  // worn patches behind baselines and down the middle
  const wear = (x, z, rx, rz, a) => {
    const [px, pz] = toPx(x, z);
    const grd = g.createRadialGradient(px, pz, 0, px, pz, (rx / 24) * W);
    grd.addColorStop(0, `rgba(176,150,96,${a})`);
    grd.addColorStop(0.6, `rgba(150,140,80,${a * 0.5})`);
    grd.addColorStop(1, 'rgba(120,130,70,0)');
    g.save();
    g.translate(px, pz); g.scale(1, (rz / rx) * (H / 44) / (W / 24)); g.translate(-px, -pz);
    g.fillStyle = grd; g.beginPath(); g.arc(px, pz, (rx / 24) * W, 0, Math.PI * 2); g.fill();
    g.restore();
  };
  for (const s of [-1, 1]) {
    wear(0, s * 12.6, 3.2, 1.4, 0.85);
    wear(0, s * 12.0, 1.4, 0.9, 0.7);
    wear(1.6, s * 12.8, 1.2, 0.7, 0.4);
    wear(-1.6, s * 12.8, 1.2, 0.7, 0.4);
    wear(0, s * 6.6, 1.6, 0.9, 0.25);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 64);
  g.strokeStyle = 'rgba(20,20,20,0.95)';
  g.lineWidth = 2;
  for (let x = 0; x <= 512; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  for (let y = 0; y <= 64; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 1.5);
  return t;
}

function wallTexture(text) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#123f25'; g.fillRect(0, 0, 2048, 128);
  g.fillStyle = '#5a3480'; g.fillRect(0, 0, 2048, 10); g.fillRect(0, 118, 2048, 10);
  g.font = 'bold 58px Georgia, serif';
  g.fillStyle = '#e9e2c8';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 2; i++) g.fillText(text, 512 + i * 1024, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Stadium {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.crowdUniforms = { uTime: { value: 0 }, uExcite: { value: 0.15 } };
    this.buildSky();
    this.buildLights();
    this.buildCourt();
    this.buildNet();
    this.buildWalls();
    this.buildStands();
    this.buildRoof();
    this.buildOfficials();
    this.buildScoreboard();
    this.excite = 0.15;
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(400, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color(0x3d7fd1) }, bottom: { value: new THREE.Color(0xdbe9f5) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){ float t = clamp(vP.y*1.6, 0.0, 1.0); vec3 col = mix(bottom, top, pow(t,0.7));
          vec2 uv = vP.xz/(vP.y+0.25)*3.0; float cl = n(uv)*0.5+n(uv*2.1)*0.3+n(uv*4.3)*0.2;
          cl = smoothstep(0.55, 0.85, cl) * smoothstep(0.02, 0.25, vP.y);
          col = mix(col, vec3(1.0), cl*0.75);
          gl_FragColor = vec4(col,1.0); }`,
    });
    this.scene.add(new THREE.Mesh(geo, mat));
    this.scene.fog = new THREE.Fog(0xcfe0ee, 90, 260);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x3a5a2a, 0.9));
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.6);
    sun.position.set(-18, 34, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const s = sun.shadow.camera;
    s.left = -26; s.right = 26; s.top = 30; s.bottom = -30; s.near = 5; s.far = 90;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);
    this.sun = sun;
  }

  buildCourt() {
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 44),
      new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.group.add(grass);

    // outer surround (beyond the textured area)
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(80, 90), new THREE.MeshStandardMaterial({ color: 0x356f2c, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.01; outer.receiveShadow = true;
    this.group.add(outer);

    const lineMat = new THREE.MeshStandardMaterial({ color: 0xf8f8f2, roughness: 0.7 });
    const L = (x, z, w, d) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.004, z); m.receiveShadow = true;
      this.group.add(m);
    };
    const lw = 0.05, { halfLen: hl, halfSingles: hs, halfDoubles: hd, serviceLine: sl } = COURT;
    for (const s of [-1, 1]) {
      L(0, s * (hl - 0.05), hd * 2 + lw, 0.1);            // baselines (10cm)
      L(s * hs, 0, lw, hl * 2);                            // singles sidelines
      L(s * hd, 0, lw, hl * 2);                            // doubles sidelines
      L(0, s * sl, hs * 2, lw);                            // service lines
      L(0, s * (hl - 0.15), lw, 0.15);                     // centre marks
    }
    L(0, 0, lw, sl * 2);                                   // centre service line
  }

  buildNet() {
    const g = new THREE.Group();
    const w = COURT.postX * 2;
    const geo = new THREE.PlaneGeometry(w, 1, 64, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) > 0 ? netHeight(x) : 0.02;
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const tex = netTexture();
    const net = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 }));
    net.castShadow = true;
    g.add(net);
    // white tape along the top
    const tapePts = [];
    for (let i = 0; i <= 32; i++) { const x = -w / 2 + (w * i) / 32; tapePts.push(new THREE.Vector3(x, netHeight(x) - 0.03, 0)); }
    const tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tapePts), 64, 0.035, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    tape.castShadow = true;
    g.add(tape);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, COURT.netCenter, 0.012), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    strap.position.y = COURT.netCenter / 2; g.add(strap);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x0f3d22, metalness: 0.4, roughness: 0.4 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.12, 12), postMat);
      post.position.set(s * COURT.postX, 0.56, 0); post.castShadow = true; g.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: 0xd6c08a, metalness: 0.8, roughness: 0.3 }));
      cap.position.set(s * COURT.postX, 1.12, 0); g.add(cap);
    }
    this.group.add(g);
  }

  buildWalls() {
    const tex = wallTexture('THE GRASS CHAMPIONSHIPS');
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    const plain = new THREE.MeshStandardMaterial({ color: GREEN_DARK, roughness: 0.85 });
    const W = 10.5, Z = 19.5, h = 1.3;
    const sideMat = new THREE.MeshStandardMaterial({ map: tex.clone(), roughness: 0.8 });
    sideMat.map.wrapS = THREE.RepeatWrapping; sideMat.map.repeat.x = 2; sideMat.map.needsUpdate = true;
    const wall = (x, z, len, rotY, textured) => {
      const face = len > 25 ? sideMat : mat;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.3), textured ? [plain, plain, plain, plain, face, plain] : plain);
      m.position.set(x, h / 2, z); m.rotation.y = rotY; m.receiveShadow = true; m.castShadow = true;
      this.group.add(m);
    };
    wall(0, -Z, W * 2, 0, true);
    wall(0, Z, W * 2, Math.PI, true);
    wall(-W, 0, Z * 2, Math.PI / 2, true);
    wall(W, 0, Z * 2, -Math.PI / 2, true);
    // courtside benches + towels
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 3), new THREE.MeshStandardMaterial({ color: 0x2b5e3a }));
    bench.position.set(-8.6, 0.25, 2.6); bench.castShadow = true; this.group.add(bench);
    const b2 = bench.clone(); b2.position.z = -2.6; this.group.add(b2);
    // flower boxes (hydrangea-ish) along the wall
    const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ roughness: 1 }), 120);
    const mtx = new THREE.Matrix4(); const col = new THREE.Color(); let k = 0;
    for (let i = 0; i < 60; i++) {
      for (const s of [-1, 1]) {
        const z = -18 + i * 0.6;
        mtx.makeTranslation(s * (W + 0.45), h + 0.12, z);
        flowers.setMatrixAt(k, mtx);
        flowers.setColorAt(k, col.setHSL(Math.random() < 0.5 ? 0.8 : 0.9, 0.55, 0.55 + Math.random() * 0.1));
        k++;
      }
    }
    this.group.add(flowers);
  }

  buildStands() {
    const rows = 20, rowDepth = 0.85, rowRise = 0.62;
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1d5233, roughness: 0.8 });
    const people = [];
    const stand = (axis, sign, halfSpan, start) => {
      // axis 'z' => stand along an end (spans x); 'x' => along a side (spans z)
      for (let r = 0; r < rows; r++) {
        const d = start + r * rowDepth, y = 1.5 + r * rowRise;
        const geo = new THREE.BoxGeometry(axis === 'z' ? halfSpan * 2 + r * rowDepth * 2 : rowDepth, y, axis === 'z' ? rowDepth : halfSpan * 2 + r * rowDepth * 2);
        const m = new THREE.Mesh(geo, seatMat);
        if (axis === 'z') m.position.set(0, y / 2, sign * (d + rowDepth / 2));
        else m.position.set(sign * (d + rowDepth / 2), y / 2, 0);
        m.receiveShadow = true;
        this.group.add(m);
        const span = halfSpan + r * rowDepth;
        for (let t = -span + 0.3; t < span - 0.3; t += 0.56) {
          if (Math.random() < 0.06) continue; // a few empty seats
          const p = axis === 'z' ? [t, y, sign * (d + rowDepth * 0.45)] : [sign * (d + rowDepth * 0.45), y, t];
          // face the court
          people.push({ p, rot: axis === 'z' ? (sign > 0 ? 0 : Math.PI) : (sign > 0 ? -Math.PI / 2 : Math.PI / 2) });
        }
      }
    };
    stand('z', -1, 10.8, 20.0);
    stand('z', 1, 10.8, 20.0);
    stand('x', -1, 19.8, 11.0);
    stand('x', 1, 19.8, 11.0);

    // crowd: instanced bodies + heads with a shader-driven bob
    const n = people.length;
    const addBob = (mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.crowdUniforms.uTime;
        shader.uniforms.uExcite = this.crowdUniforms.uExcite;
        shader.vertexShader = 'uniform float uTime; uniform float uExcite;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float fi = float(gl_InstanceID);
           float ph = fract(sin(fi*12.9898)*43758.5453)*6.283;
           transformed.y += max(0.0, sin(uTime*(6.0+mod(fi,5.0)) + ph)) * 0.22 * uExcite;`
        );
      };
      return mat;
    };
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.55, 0.3).translate(0, 0.32, 0), addBob(new THREE.MeshStandardMaterial({ roughness: 0.9 })), n);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.74, 0), addBob(new THREE.MeshStandardMaterial({ roughness: 0.8 })), n);
    const hats = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 10).translate(0, 0.84, 0), addBob(new THREE.MeshStandardMaterial({ roughness: 0.8 })), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    const shirt = [0xffffff, 0xf3e6c4, 0x2a4d8f, 0xd04848, 0x3f8f5a, 0x222222, 0xe8b04b, 0x8f5fbf, 0x7fb6e0, 0xf08cb0];
    const skin = [0xf1c7a5, 0xe0ac86, 0xc68a62, 0x8d5a3b, 0x5b3a26, 0xf6d6bd];
    let hatCount = 0;
    people.forEach((pp, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), pp.rot);
      m.compose(new THREE.Vector3(...pp.p), q, new THREE.Vector3(1, 0.9 + Math.random() * 0.25, 1));
      body.setMatrixAt(i, m);
      head.setMatrixAt(i, m);
      body.setColorAt(i, c.setHex(shirt[(Math.random() * shirt.length) | 0]));
      head.setColorAt(i, c.setHex(skin[(Math.random() * skin.length) | 0]));
      if (Math.random() < 0.22) {
        hats.setMatrixAt(hatCount, m);
        hats.setColorAt(hatCount, c.setHex(Math.random() < 0.6 ? 0xf5f0e0 : 0x2b2b5a));
        hatCount++;
      }
    });
    hats.count = hatCount;
    this.group.add(body, head, hats);
  }

  buildRoof() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1b4a2e, roughness: 0.6, metalness: 0.2 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xd9dcd6, roughness: 0.5, metalness: 0.5 });
    const y = 15.0 + 1.5;
    const ring = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), mat); m.position.set(x, y, z); m.castShadow = true; this.group.add(m); };
    ring(70, 12, 0, -38); ring(70, 12, 0, 38); ring(14, 88, -29, 0); ring(14, 88, 29, 0);
    // fascia + trusses
    for (let i = -6; i <= 6; i++) {
      for (const s of [-1, 1]) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 9), steel);
        t.position.set(s * 25, y - 0.4, i * 6.5); t.rotation.y = Math.PI / 2; this.group.add(t);
      }
    }
    const fasc = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), new THREE.MeshStandardMaterial({ color: PURPLE, roughness: 0.6 })); m.position.set(x, y - 1, z); this.group.add(m); };
    fasc(44, 0.3, 0, -32); fasc(44, 0.3, 0, 32); fasc(0.3, 64, -22, 0); fasc(0.3, 64, 22, 0);
    // supporting back walls
    const back = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 17, d), mat); m.position.set(x, 8.5, z); this.group.add(m); };
    back(60, 1, 0, -38.5); back(60, 1, 0, 38.5); back(1, 78, -29, 0); back(1, 78, 29, 0);
  }

  buildOfficials() {
    const chairMat = new THREE.MeshStandardMaterial({ color: 0x0f3d22, roughness: 0.6 });
    const chair = new THREE.Group();
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.9), chairMat); legs.position.y = 1.0; chair.add(legs);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 1.0), chairMat); seat.position.y = 2.05; chair.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 1.0), chairMat); back.position.set(-0.45, 2.5, 0); chair.add(back);
    const ump = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), new THREE.MeshStandardMaterial({ color: 0x3b2a5a })); ump.position.set(-0.1, 2.5, 0); chair.add(ump);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe8b996 })); head.position.set(-0.1, 2.98, 0); chair.add(head);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), new THREE.MeshStandardMaterial({ color: 0xf3ecd8 })); hat.position.set(-0.1, 3.08, 0); chair.add(hat);
    chair.position.set(-7.4, 0, 0);
    chair.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(chair);
    // line judges in the corners
    const judge = (x, z, ry) => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.45, 4, 8), new THREE.MeshStandardMaterial({ color: 0x3b2a5a })); b.position.y = 0.75; g.add(b);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd9a582 })); h.position.y = 1.18; g.add(h);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), new THREE.MeshStandardMaterial({ color: 0x1d5233 })); s.position.y = 0.22; g.add(s);
      g.position.set(x, 0, z); g.rotation.y = ry; g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.group.add(g);
    };
    judge(-9.6, 17.5, 0.6); judge(9.6, 17.5, -0.6); judge(-9.6, -17.5, 2.5); judge(9.6, -17.5, -2.5);
  }

  buildScoreboard() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 384;
    this.sbCanvas = c;
    this.sbTex = new THREE.CanvasTexture(c);
    this.sbTex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), new THREE.MeshBasicMaterial({ map: this.sbTex, toneMapped: false }));
    board.position.set(0, 11.2, -30.6);
    this.group.add(board);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.6, 5.1, 0.4), new THREE.MeshStandardMaterial({ color: 0x0b2b18 }));
    frame.position.set(0, 11.2, -30.85);
    this.group.add(frame);
    this.updateScoreboard({ names: ['PLAYER', 'OPPONENT'], sets: [0, 0], games: [0, 0], points: ['0', '0'], server: 0 });
  }

  updateScoreboard(s) {
    const g = this.sbCanvas.getContext('2d');
    g.fillStyle = '#0d3320'; g.fillRect(0, 0, 1024, 384);
    g.fillStyle = '#4b2a6b'; g.fillRect(0, 0, 1024, 56);
    g.font = 'bold 34px Georgia, serif'; g.fillStyle = '#efe6c8'; g.textAlign = 'center';
    g.fillText('CENTRE COURT', 512, 40);
    g.textAlign = 'left';
    for (let i = 0; i < 2; i++) {
      const y = 140 + i * 130;
      g.fillStyle = '#efe6c8'; g.font = 'bold 64px Georgia, serif';
      g.fillText(s.names[i].toUpperCase().slice(0, 14), 60, y);
      if (s.server === i) { g.fillStyle = '#e8d34a'; g.beginPath(); g.arc(34, y - 22, 12, 0, 7); g.fill(); }
      g.fillStyle = '#ffffff'; g.font = 'bold 72px monospace';
      g.fillText(String(s.sets[i]), 640, y);
      g.fillText(String(s.games[i]), 760, y);
      g.fillStyle = '#e8d34a';
      g.fillText(String(s.points[i]), 880, y);
    }
    this.sbTex.needsUpdate = true;
  }

  setExcitement(v) { this.excite = Math.max(this.excite, v); }

  update(dt, t) {
    this.excite += (0.12 - this.excite) * Math.min(1, dt * 0.8);
    this.crowdUniforms.uTime.value = t;
    this.crowdUniforms.uExcite.value = this.excite;
  }
}
