// 3D描画
import * as THREE from './lib/three.js';
import { N, T, idx, inb, isLand, isRoadPattern, townRadius } from './world.js';
import { DIRS, opp, turnDiff, stationTiles } from './track.js';
import { FACILITIES, LANDMARKS, STATION_LEVELS, TRAINS, FACILITY_RADIUS } from './data.js';
import { OCC, BTYPES } from './game.js';
import {
  GB, MAT, buildingModel, treeTrunkGeom, treeFoliageGeom, stationModel, facilityModel, facilitySpinner,
  landmarkModel, landmarkSpinner, portalModel, carModel, emojiTexture, softCircleTexture,
} from './models.js';
import { mulberry32, clamp, lerp } from './util.js';

const V = 2 * N + 1;
const WATER_Y = -0.12;

const SKY_KEYS = [
  { p: 0.00, sky: 0x8fcdf2, hor: 0xe6f3f6, sun: 0xfff0d6, si: 2.4, hs: 0xcfe8ff, hg: 0x8f9c6c, hi: 1.15, glow: 0, elev: 32, bloom: 0.18 },
  { p: 0.33, sky: 0x62b8ee, hor: 0xdcf0fb, sun: 0xffffff, si: 2.7, hs: 0xd6ecff, hg: 0x8f9c6c, hi: 1.2, glow: 0, elev: 62, bloom: 0.15 },
  { p: 0.60, sky: 0x7cc0ec, hor: 0xf0ecd8, sun: 0xfff0d0, si: 2.4, hs: 0xd6e6f5, hg: 0x8f9c6c, hi: 1.1, glow: 0, elev: 30, bloom: 0.18 },
  { p: 0.69, sky: 0xf08a62, hor: 0xffcf8f, sun: 0xff9448, si: 1.5, hs: 0xffb48c, hg: 0x6d5a48, hi: 0.85, glow: 0.55, elev: 9, bloom: 0.45 },
  { p: 0.76, sky: 0x26386a, hor: 0x5d5287, sun: 0x9db2ff, si: 0.45, hs: 0x4a5c98, hg: 0x1e2436, hi: 0.5, glow: 1, elev: 50, bloom: 0.7 },
  { p: 0.92, sky: 0x18234c, hor: 0x3b4677, sun: 0x9db2ff, si: 0.4, hs: 0x44558e, hg: 0x1e2436, hi: 0.48, glow: 1, elev: 50, bloom: 0.7 },
  { p: 0.97, sky: 0xf2a982, hor: 0xffdcb8, sun: 0xffc187, si: 1.3, hs: 0xffc9a8, hg: 0x6d6a58, hi: 0.8, glow: 0.35, elev: 10, bloom: 0.4 },
  { p: 1.00, sky: 0x8fcdf2, hor: 0xe6f3f6, sun: 0xfff0d6, si: 2.4, hs: 0xcfe8ff, hg: 0x8f9c6c, hi: 1.15, glow: 0, elev: 32, bloom: 0.18 },
];
const cA = new THREE.Color(), cB = new THREE.Color();
function lerpHex(a, b, t, out) { cA.setHex(a); cB.setHex(b); return out.copy(cA).lerp(cB, t); }

function hash(k) { let x = (k * 2654435761) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x45d9f3b) >>> 0; x ^= x >>> 16; return x >>> 0; }

export class Renderer {
  constructor(canvas, labelLayer) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.quality = 'high';
    this.dayNight = true;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
    this.camera.position.set(N / 2 + 20, 30, N / 2 + 26);

    this.controls = new THREE.MapControls(this.camera, canvas);
    const c = this.controls;
    c.enableDamping = true; c.dampingFactor = 0.09;
    c.screenSpacePanning = false;
    c.minDistance = 7; c.maxDistance = 85;
    c.minPolarAngle = 0.3; c.maxPolarAngle = 1.18;
    c.zoomToCursor = true;
    c.panSpeed = 1.1; c.rotateSpeed = 0.6;
    c.target.set(N / 2, 0, N / 2);
    c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

    // 光
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8f9c6c, 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    // 空
    this.skyUniforms = { top: { value: new THREE.Color(0x62b8ee) }, hor: { value: new THREE.Color(0xdcf0fb) } };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float t = clamp(abs(vP.y)*1.8+0.05, 0.0, 1.0); gl_FragColor = vec4(mix(hor, top, t), 1.0); }',
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), skyMat);
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(0xdcf0fb, 90, 230);

    // ポストプロセス
    this.composer = new THREE.EffectComposer(this.renderer);
    this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new THREE.OutputPass());

    // 地形マテリアル（季節）
    this.uSnow = { value: 0 }; this.uTint = { value: new THREE.Color(1, 1, 1) }; this.uTime = { value: 0 };
    this.terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
    this.terrainMat.onBeforeCompile = (sh) => {
      sh.uniforms.uSnow = this.uSnow; sh.uniforms.uTint = this.uTint;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uSnow; uniform vec3 uTint;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP)));
          float landM = step(-0.04, vWP.y);
          float low = 1.0 - smoothstep(0.4, 1.2, vWP.y);
          diffuseColor.rgb *= mix(vec3(1.0), uTint, landM * low);
          float flatM = smoothstep(0.45, 0.8, abs(fn.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94,0.96,1.0), uSnow * landM * flatM);`);
    };
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x35a8db, transparent: true, opacity: 0.8, roughness: 0.12, metalness: 0.05, flatShading: true });
    this.waterMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.z += sin(position.x*1.7 + uTime*1.1)*0.018 + cos(position.y*2.1 + uTime*0.9)*0.018;`);
    };
    this.railMat = new THREE.MeshStandardMaterial({ color: 0xc9cdd2, roughness: 0.35, metalness: 0.7 });
    this.sleeperMat = new THREE.MeshStandardMaterial({ color: 0x6b5643, roughness: 0.9 });
    this.leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    this.trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    this.sideMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.lineMat = new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.85, depthWrite: false });

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.tmpV = new THREE.Vector3();

    this.world = null;
    this.trainObjs = new Map();
    this.labels = new Map();
    this.floats = [];
    this.spinners = [];
    this.particles = [];
    this.dirty = {};
    this.time = 0;
    this.autoOrbit = false;
    this.overlay = new THREE.Group(); this.scene.add(this.overlay);
    this.initParticles();
    this.initWeather();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'high' ? Math.min(dpr, 2) : q === 'mid' ? Math.min(dpr, 1.5) : 1);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } });
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ===== ゲーム設定 =====
  setGame(game) {
    if (this.game) for (const off of this.offs || []) off();
    this.game = game;
    if (this.worldGroup) { this.scene.remove(this.worldGroup); this.disposeGroup(this.worldGroup); }
    for (const l of this.labels.values()) l.el.remove();
    this.labels.clear();
    for (const f of this.floats) f.el.remove();
    this.floats = [];
    this.trainObjs.clear();
    this.spinners = [];
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.groups = {};
    for (const k of ['terrain', 'roads', 'trees', 'buildings', 'track', 'stations', 'facilities', 'landmarks', 'trains']) {
      this.groups[k] = new THREE.Group(); this.worldGroup.add(this.groups[k]);
    }
    this.buildTerrain();
    this.buildLandmarks();
    this.dirty = { roads: true, trees: true, buildings: true, track: true, stations: true, facilities: true, trains: true };
    this.offs = [
      game.on('towns', () => { this.dirty.buildings = true; this.dirty.trees = true; this.dirty.roads = true; }),
      game.on('track', () => { this.dirty.track = true; this.dirty.trees = true; this.dirty.roads = true; }),
      game.on('stations', () => { this.dirty.stations = true; this.dirty.trees = true; this.dirty.roads = true; }),
      game.on('facilities', () => { this.dirty.facilities = true; this.dirty.trees = true; this.dirty.roads = true; }),
      game.on('trains', () => { this.dirty.trains = true; }),
      game.on('routes', () => { this.dirty.stations = true; }),
      game.on('season', () => { this.dirty.trees = true; }),
      game.on('float', (f) => this.addFloat(f)),
      game.on('dust', (x, z) => this.burst(x, z)),
      game.on('combo', ({ station }) => this.sparkle(station.i + 0.5, station.j + 0.5)),
    ];
  }

  disposeGroup(g) {
    g.traverse(o => {
      if (o.isMesh || o.isInstancedMesh || o.isLineSegments) {
        if (o.userData.ownGeom) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      }
    });
  }
  clearGroup(name) {
    const g = this.groups[name];
    this.disposeGroup(g);
    g.clear();
    return g;
  }

  focus(x, z, dist) {
    const c = this.controls;
    const off = this.camera.position.clone().sub(c.target);
    if (dist) off.setLength(dist);
    c.target.set(x, 0, z);
    this.camera.position.copy(c.target).add(off);
    c.update();
  }
  flyTo(x, z) { this.fly = { x, z, t: 0, sx: this.controls.target.x, sz: this.controls.target.z }; }

  // ===== 地形 =====
  buildTerrain() {
    const w = this.game.world;
    const tiles = w.tiles;
    const tileAt = (i, j) => tiles[idx(clamp(i, 0, N - 1), clamp(j, 0, N - 1))];
    const H = new Float32Array(V * V);
    const allM = new Uint8Array(V * V), allW = new Uint8Array(V * V);
    for (let vj = 0; vj < V; vj++) for (let vi = 0; vi < V; vi++) {
      const is = vi % 2 === 0 ? [vi / 2 - 1, vi / 2] : [(vi - 1) / 2];
      const js = vj % 2 === 0 ? [vj / 2 - 1, vj / 2] : [(vj - 1) / 2];
      let m = true, wa = true;
      for (const i of is) for (const j of js) { const t = tileAt(i, j); if (t !== T.MOUNTAIN) m = false; if (t !== T.WATER) wa = false; }
      allM[vj * V + vi] = m ? 1 : 0; allW[vj * V + vi] = wa ? 1 : 0;
    }
    const bfs = (mask) => {
      const d = new Int16Array(V * V).fill(-1); const q = [];
      for (let k = 0; k < V * V; k++) if (!mask[k]) { d[k] = 0; q.push(k); }
      for (let h = 0; h < q.length; h++) {
        const k = q[h]; const x = k % V, y = (k / V) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= V || b >= V) continue;
          const kk = b * V + a; if (d[kk] < 0) { d[kk] = d[k] + 1; q.push(kk); }
        }
      }
      return d;
    };
    const dm = bfs(allM), dw = bfs(allW);
    const rnd = mulberry32(w.seed * 3 + 7);
    const noise = new Float32Array(V * V); for (let k = 0; k < noise.length; k++) noise[k] = rnd();
    for (let k = 0; k < V * V; k++) {
      if (allM[k]) H[k] = 0.6 + (dm[k] - 1) * 0.42 * (0.75 + noise[k] * 0.55) + noise[(k * 7) % noise.length] * 0.15;
      else if (allW[k]) H[k] = -(0.2 + Math.min(dw[k], 6) * 0.14);
      else H[k] = 0;
    }
    this.H = H;
    // 三角形
    const pos = [], col = [];
    const c = new THREE.Color();
    const pal = {
      [T.GRASS]: [0x8fd462, 0x88cf5c, 0x95d86a, 0x83c957],
      [T.FOREST]: [0x72b94f, 0x6ab348, 0x78bf55],
      [T.SAND]: [0xf0e0a6, 0xebd99a, 0xf3e5b0],
    };
    const vtx = (vi, vj) => [vi / 2, H[vj * V + vi], vj / 2];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = tiles[idx(i, j)];
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
        const vi = 2 * i + a, vj = 2 * j + b;
        const p00 = vtx(vi, vj), p10 = vtx(vi + 1, vj), p01 = vtx(vi, vj + 1), p11 = vtx(vi + 1, vj + 1);
        const hs = (p00[1] + p10[1] + p01[1] + p11[1]) / 4;
        const hsh = hash(j * 1000 + i * 4 + b * 2 + a);
        const jit = 1 + ((hsh % 100) / 100 - 0.5) * 0.06;
        if (t === T.MOUNTAIN || hs > 0.05) {
          if (hs > 2.5) c.setHex(0xf4f6f8);
          else if (hs > 1.6) c.setHex(0xa39886).lerp(cA.setHex(0xf0f2f4), clamp((hs - 2.1) / 0.4, 0, 1));
          else if (hs > 0.7) c.setHex(0x7fae55).lerp(cA.setHex(0xa39886), clamp((hs - 0.7) / 0.9, 0, 1));
          else c.setHex(0x7bbf55);
        } else if (t === T.WATER || hs < -0.01) {
          if (hs > -0.3) c.setHex(0xe2d39b); else c.setHex(0x6c9d93).lerp(cA.setHex(0x2f6e86), clamp((-hs - 0.3) / 0.6, 0, 1));
        } else {
          const p = pal[t] || pal[T.GRASS];
          c.setHex(p[hsh % p.length]);
        }
        c.multiplyScalar(jit);
        const flip = (a + b) % 2 === 0;
        const tris = flip ? [[p00, p01, p11], [p00, p11, p10]] : [[p00, p01, p10], [p10, p01, p11]];
        for (const tri of tris) for (const p of tri) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.terrainMat);
    mesh.receiveShadow = true; mesh.castShadow = true;
    mesh.userData.ownGeom = true;
    this.groups.terrain.add(mesh);

    // 側面（ジオラマ風）
    const sp = [], sc = [];
    const BOT = -2.4;
    const soilTop = new THREE.Color(0x9a6b43), soilMid = new THREE.Color(0x7a5232), soilBot = new THREE.Color(0x4f3825);
    const edge = (pts) => {
      for (let n = 0; n < pts.length - 1; n++) {
        const [x0, z0, h0] = pts[n], [x1, z1, h1] = pts[n + 1];
        const t0 = Math.min(h0, -0.02), t1 = Math.min(h1, -0.02);
        const m = -0.9;
        const quad = (ya0, ya1, yb0, yb1, ca, cb) => {
          sp.push(x0, ya0, z0, x1, ya1, z1, x1, yb1, z1, x0, ya0, z0, x1, yb1, z1, x0, yb0, z0);
          sc.push(ca.r, ca.g, ca.b, ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cb.r, cb.g, cb.b);
        };
        quad(Math.max(h0, 0) > 0 ? h0 : t0, Math.max(h1, 0) > 0 ? h1 : t1, m, m, soilTop, soilMid);
        quad(m, m, BOT, BOT, soilMid, soilBot);
      }
    };
    const row = (fixed, isX, rev) => {
      const pts = [];
      for (let v = 0; v < V; v++) {
        const vi = isX ? v : fixed, vj = isX ? fixed : v;
        pts.push([vi / 2, vj / 2, H[vj * V + vi]]);
      }
      if (rev) pts.reverse();
      edge(pts);
    };
    row(0, true, true); row(V - 1, true, false); row(0, false, false); row(V - 1, false, true);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    sg.computeVertexNormals();
    const side = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    side.userData.ownGeom = true;
    this.groups.terrain.add(side);
    // 水面
    const wg = new THREE.PlaneGeometry(N, N, 96, 96);
    const water = new THREE.Mesh(wg, this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(N / 2, WATER_Y, N / 2);
    water.receiveShadow = true;
    water.userData.ownGeom = true;
    this.groups.terrain.add(water);
    // 水の側面
    const wp = [];
    const wside = (x0, z0, x1, z1, h0f, h1f) => { wp.push(x0, WATER_Y, z0, x1, WATER_Y, z1, x1, h1f, z1, x0, WATER_Y, z0, x1, h1f, z1, x0, h0f, z0); };
    for (let v = 0; v < V - 1; v++) {
      for (const [vi0, vj0, vi1, vj1] of [[v, 0, v + 1, 0], [v, V - 1, v + 1, V - 1], [0, v, 0, v + 1], [V - 1, v, V - 1, v + 1]]) {
        const h0 = H[vj0 * V + vi0], h1 = H[vj1 * V + vi1];
        if (h0 < WATER_Y || h1 < WATER_Y) wside(vi0 / 2, vj0 / 2, vi1 / 2, vj1 / 2, Math.min(h0, WATER_Y), Math.min(h1, WATER_Y));
      }
    }
    const wsg = new THREE.BufferGeometry(); wsg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wsg.computeVertexNormals();
    const ws = new THREE.Mesh(wsg, new THREE.MeshStandardMaterial({ color: 0x2b8fc2, transparent: true, opacity: 0.75, side: THREE.DoubleSide, roughness: 0.2 }));
    ws.userData.ownGeom = true;
    this.groups.terrain.add(ws);
    // グリッド
    const gp = [];
    for (let k = 0; k <= N; k++) { gp.push(k, 0.02, 0, k, 0.02, N, 0, 0.02, k, N, 0.02, k); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    this.grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    this.grid.userData.ownGeom = true;
    this.grid.visible = false;
    this.groups.terrain.add(this.grid);
  }

  heightAt(x, z) {
    const fx = clamp(x * 2, 0, V - 1.001), fz = clamp(z * 2, 0, V - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const H = this.H;
    const a = H[j * V + i], b = H[j * V + i + 1], c = H[(j + 1) * V + i], d = H[(j + 1) * V + i + 1];
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  // ===== 道路 =====
  roadSet() {
    const g = this.game, set = new Set();
    for (const t of g.s.towns) {
      const r = Math.ceil(townRadius(t.pop) + 1);
      for (let j = t.cz - r; j <= t.cz + r; j++) for (let i = t.cx - r; i <= t.cx + r; i++) {
        if (!inb(i, j) || i < 1 || j < 1 || i > N - 2 || j > N - 2) continue;
        const k = idx(i, j);
        if (!isLand(g.world.tiles[k])) continue;
        const o = g.occKind[k];
        if (o !== OCC.NONE) continue;
        if (isRoadPattern(t, i, j)) set.add(k);
      }
    }
    return set;
  }
  buildRoads() {
    const grp = this.clearGroup('roads');
    const roads = this.roadSet();
    this.roads = roads;
    const b = new GB();
    for (const k of roads) {
      const i = k % N, j = (k / N) | 0;
      const x = i + 0.5, z = j + 0.5;
      b.box(0.5, 0.012, 0.5, 0xcfc8b8, x, 0, z);
      b.box(0.38, 0.016, 0.38, 0x6c7176, x, 0, z);
      for (const d of [0, 2, 4, 6]) {
        const [dx, dz] = DIRS[d];
        const nk = idx(i + dx, j + dz);
        if (!inb(i + dx, j + dz)) continue;
        if (!roads.has(nk) && !(this.game.trackBits[nk] && roads.has(idx(i + 2 * dx, j + 2 * dz)))) continue;
        const cx = x + dx * 0.375, cz = z + dz * 0.375;
        const along = dx !== 0;
        b.box(along ? 0.25 : 0.5, 0.012, along ? 0.5 : 0.25, 0xcfc8b8, cx, 0, cz);
        b.box(along ? 0.26 : 0.38, 0.016, along ? 0.38 : 0.26, 0x6c7176, cx, 0, cz);
        b.box(along ? 0.14 : 0.025, 0.018, along ? 0.025 : 0.14, 0xf5f5f5, cx, 0, cz);
      }
    }
    // 踏切
    for (const k of roads) {
      const i = k % N, j = (k / N) | 0;
      for (const d of [0, 2, 4, 6]) {
        const [dx, dz] = DIRS[d];
        if (!inb(i + dx, j + dz)) continue;
        const nk = idx(i + dx, j + dz);
        if (this.game.trackBits[nk] && roads.has(idx(i + 2 * dx, j + 2 * dz)) && this.game.occKind[nk] === OCC.NONE) {
          const along = dx !== 0;
          b.box(along ? 1.0 : 0.38, 0.03, along ? 0.38 : 1.0, 0x8a8f94, i + 0.5 + dx, 0, j + 0.5 + dz);
        }
      }
    }
    const { geom } = b.build();
    if (!geom) return;
    const m = new THREE.Mesh(geom, MAT.base);
    m.receiveShadow = true; m.userData.ownGeom = true;
    grp.add(m);
  }

  // ===== 木 =====
  buildTrees() {
    const grp = this.clearGroup('trees');
    const g = this.game, w = g.world;
    const roads = this.roads || new Set();
    const items = [];
    const season = g.season ? g.season() : 'summer';
    for (let k = 0; k < N * N; k++) {
      const t = w.tiles[k];
      if (g.occKind[k] !== OCC.NONE || g.trackBits[k] || roads.has(k)) continue;
      const h = hash(k + 99);
      const r = mulberry32(h);
      const i = k % N, j = (k / N) | 0;
      let count = 0, conifer = 0.4;
      if (t === T.FOREST) count = 2 + (h % 2);
      else if (t === T.GRASS) count = (h % 100) < 4 ? 1 : 0;
      else if (t === T.MOUNTAIN) { count = (h % 3) ? 2 : 1; conifer = 0.9; }
      // 駅の出入口付近は木を置かない
      for (let n = 0; n < count; n++) {
        const x = i + 0.2 + r() * 0.6, z = j + 0.2 + r() * 0.6;
        let y = 0;
        if (t === T.MOUNTAIN) { y = this.heightAt(x, z); if (y > 1.5) continue; }
        items.push({ x, y, z, s: 0.75 + r() * 0.55, rot: r() * 6.28, kind: r() < conifer ? 0 : 1, v: r() });
      }
    }
    const trunks = new THREE.InstancedMesh(treeTrunkGeom(), this.trunkMat, items.length);
    const fol = [0, 1].map(kind => new THREE.InstancedMesh(treeFoliageGeom(kind), this.leafMat, items.filter(it => it.kind === kind).length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const cnt = [0, 0];
    const col = new THREE.Color();
    items.forEach((it, n) => {
      q.setFromEuler(e.set(0, it.rot, 0)); s.setScalar(it.s); p.set(it.x, it.y, it.z);
      m.compose(p, q, s);
      trunks.setMatrixAt(n, m);
      const f = fol[it.kind]; const c = cnt[it.kind]++;
      f.setMatrixAt(c, m);
      f.setColorAt(c, this.treeColor(season, it.kind, it.v, col));
    });
    for (const im of [trunks, ...fol]) { im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; grp.add(im); }
  }

  treeColor(season, kind, v, out) {
    if (kind === 0) {
      if (season === 'winter') return out.setHex(v < 0.5 ? 0xe3ece9 : 0x5d8f66);
      return out.setHex([0x3f8f4a, 0x4a9a52, 0x377f43][Math.floor(v * 3)]);
    }
    switch (season) {
      case 'spring': return out.setHex(v < 0.4 ? [0xffb7d0, 0xffc8dc, 0xf9a8c6][Math.floor(v * 7.5) % 3] : [0x9ccc65, 0x8bc34a, 0xaed581][Math.floor(v * 3)]);
      case 'summer': return out.setHex([0x5cb85c, 0x4caf50, 0x66bb6a, 0x43a047][Math.floor(v * 4)]);
      case 'autumn': return out.setHex([0xe67e22, 0xd35400, 0xf1c40f, 0xc0392b, 0xe8a33d][Math.floor(v * 5)]);
      default: return out.setHex(v < 0.6 ? 0xeef3f5 : 0xa1887f);
    }
  }

  // ===== 建物 =====
  buildBuildings() {
    const grp = this.clearGroup('buildings');
    const groups = new Map();
    for (const b of this.game.s.buildings) {
      const key = b.t * 10 + (b.t === 0 ? b.v % 6 : b.v % 4);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), e = new THREE.Euler();
    for (const [key, list] of groups) {
      const t = Math.floor(key / 10), v = key % 10;
      const { geom, glow } = buildingModel(t, v);
      const im = new THREE.InstancedMesh(geom, MAT.base, list.length);
      const ig = glow ? new THREE.InstancedMesh(glow, MAT.glow, list.length) : null;
      list.forEach((b, n) => {
        const i = b.k % N, j = (b.k / N) | 0;
        q.setFromEuler(e.set(0, (b.r || 0) * Math.PI / 2, 0));
        p.set(i + 0.5, 0, j + 0.5);
        m.compose(p, q, s);
        im.setMatrixAt(n, m); if (ig) ig.setMatrixAt(n, m);
      });
      im.castShadow = true; im.receiveShadow = true;
      grp.add(im); if (ig) grp.add(ig);
    }
  }

  // ===== 線路 =====
  buildTrack() {
    const grp = this.clearGroup('track');
    const g = this.game, w = g.world;
    const bal = { p: [], c: [] };
    const rails = [];
    const sleepers = [];
    const bridge = new GB();
    const portals = [];
    const cBal = new THREE.Color(0xa39785), cBalEdge = new THREE.Color(0x8a7e6d), cDeck = new THREE.Color(0xbab3a6);
    const pushRibbon = (arr, pts, off, width, y, color) => {
      for (let n = 0; n < pts.length - 1; n++) {
        const [x0, z0, nx0, nz0] = pts[n], [x1, z1, nx1, nz1] = pts[n + 1];
        const a0x = x0 + nx0 * (off - width / 2), a0z = z0 + nz0 * (off - width / 2);
        const b0x = x0 + nx0 * (off + width / 2), b0z = z0 + nz0 * (off + width / 2);
        const a1x = x1 + nx1 * (off - width / 2), a1z = z1 + nz1 * (off - width / 2);
        const b1x = x1 + nx1 * (off + width / 2), b1z = z1 + nz1 * (off + width / 2);
        arr.p.push(a0x, y, a0z, b1x, y, b1z, b0x, y, b0z, a0x, y, a0z, a1x, y, a1z, b1x, y, b1z);
        for (let q = 0; q < 6; q++) arr.c.push(color.r, color.g, color.b);
      }
    };
    const railBar = (pts, off) => {
      const top = 0.055, bot = 0.03, hw = 0.011;
      for (let n = 0; n < pts.length - 1; n++) {
        const [x0, z0, nx0, nz0] = pts[n], [x1, z1, nx1, nz1] = pts[n + 1];
        const L0 = [x0 + nx0 * (off - hw), z0 + nz0 * (off - hw)], R0 = [x0 + nx0 * (off + hw), z0 + nz0 * (off + hw)];
        const L1 = [x1 + nx1 * (off - hw), z1 + nz1 * (off - hw)], R1 = [x1 + nx1 * (off + hw), z1 + nz1 * (off + hw)];
        rails.push(L0[0], top, L0[1], R1[0], top, R1[1], R0[0], top, R0[1], L0[0], top, L0[1], L1[0], top, L1[1], R1[0], top, R1[1]);
        rails.push(R0[0], top, R0[1], R1[0], top, R1[1], R1[0], bot, R1[1], R0[0], top, R0[1], R1[0], bot, R1[1], R0[0], bot, R0[1]);
        rails.push(L1[0], top, L1[1], L0[0], top, L0[1], L0[0], bot, L0[1], L1[0], top, L1[1], L0[0], bot, L0[1], L1[0], bot, L1[1]);
      }
    };
    for (let k = 0; k < N * N; k++) {
      const bits = g.trackBits[k];
      if (!bits) continue;
      const t = w.tiles[k];
      const i = k % N, j = (k / N) | 0;
      const cx = i + 0.5, cz = j + 0.5;
      const dirs = []; for (let d = 0; d < 8; d++) if (bits & (1 << d)) dirs.push(d);
      // トンネル入口
      if (t !== T.MOUNTAIN) for (const d of dirs) {
        const ni = i + DIRS[d][0], nj = j + DIRS[d][1];
        if (inb(ni, nj) && w.tiles[idx(ni, nj)] === T.MOUNTAIN) portals.push([cx + DIRS[d][0] * 0.5, cz + DIRS[d][1] * 0.5, d]);
      }
      if (t === T.MOUNTAIN) continue;
      const pieces = [];
      const used = new Set();
      for (let a = 0; a < dirs.length; a++) for (let b = a + 1; b < dirs.length; b++) {
        if (turnDiff(dirs[a], opp(dirs[b])) <= 1) { pieces.push([dirs[a], dirs[b]]); used.add(dirs[a]); used.add(dirs[b]); }
      }
      for (const d of dirs) if (!used.has(d)) pieces.push([d, -1]);
      const isBridge = t === T.WATER;
      for (const [d1, d2] of pieces) {
        const A = [cx + DIRS[d1][0] * 0.5, cz + DIRS[d1][1] * 0.5];
        const B = d2 >= 0 ? [cx + DIRS[d2][0] * 0.5, cz + DIRS[d2][1] * 0.5] : [cx, cz];
        const straight = d2 < 0 || d2 === opp(d1);
        const S = straight ? 3 : 9;
        const pts = [];
        for (let s = 0; s <= S; s++) {
          const tt = s / S, u = 1 - tt;
          let x, z, tx, tz;
          if (straight) { x = A[0] + (B[0] - A[0]) * tt; z = A[1] + (B[1] - A[1]) * tt; tx = B[0] - A[0]; tz = B[1] - A[1]; }
          else {
            x = u * u * A[0] + 2 * u * tt * cx + tt * tt * B[0]; z = u * u * A[1] + 2 * u * tt * cz + tt * tt * B[1];
            tx = 2 * u * (cx - A[0]) + 2 * tt * (B[0] - cx); tz = 2 * u * (cz - A[1]) + 2 * tt * (B[1] - cz);
          }
          const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          pts.push([x, z, tz, -tx, tx, tz]);
        }
        if (isBridge) {
          pushRibbon(bal, pts, 0, 0.78, 0.018, cDeck);
          for (const o of [-0.38, 0.38]) pushRibbon(bal, pts, o, 0.03, 0.09, new THREE.Color(0xd0453a));
        } else {
          pushRibbon(bal, pts, 0, 0.74, 0.008, cBalEdge);
          pushRibbon(bal, pts, 0, 0.62, 0.02, cBal);
        }
        for (const o of [0.16, -0.16]) {
          railBar(pts, o - 0.052); railBar(pts, o + 0.052);
          // まくらぎ
          let acc = 0;
          for (let n = 0; n < pts.length - 1; n++) {
            const seg = Math.hypot(pts[n + 1][0] - pts[n][0], pts[n + 1][1] - pts[n][1]);
            while (acc < seg) {
              const f = acc / seg;
              const x = pts[n][0] + (pts[n + 1][0] - pts[n][0]) * f, z = pts[n][1] + (pts[n + 1][1] - pts[n][1]) * f;
              const nx = pts[n][2], nz = pts[n][3];
              sleepers.push([x + nx * o, z + nz * o, Math.atan2(pts[n][4], pts[n][5])]);
              acc += 0.125;
            }
            acc -= seg;
          }
        }
      }
      if (isBridge) {
        const d0 = dirs[0];
        bridge.box(0.2, 1.1, 0.2, 0xb5ada0, cx, -1.1, cz);
        bridge.box(0.75, 0.1, 0.75, 0xa89f90, cx, -0.08, cz, { ry: -Math.atan2(DIRS[d0][1], DIRS[d0][0]) });
      }
    }
    // メッシュ化
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(bal.p, 3));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(bal.c, 3));
    bg.computeVertexNormals();
    const bm = new THREE.Mesh(bg, MAT.base); bm.receiveShadow = true; bm.userData.ownGeom = true; grp.add(bm);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rails, 3)); rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, this.railMat); rm.userData.ownGeom = true; rm.castShadow = false; rm.receiveShadow = true; grp.add(rm);
    if (sleepers.length) {
      const sgeo = new THREE.BoxGeometry(0.2, 0.02, 0.045);
      const sm = new THREE.InstancedMesh(sgeo, this.sleeperMat, sleepers.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
      sleepers.forEach(([x, z, r], n) => { q.setFromEuler(e.set(0, r, 0)); p.set(x, 0.03, z); m.compose(p, q, s); sm.setMatrixAt(n, m); });
      sm.receiveShadow = true; sm.userData.ownGeom = true; grp.add(sm);
    }
    const bb = bridge.build();
    if (bb.geom) { const m = new THREE.Mesh(bb.geom, MAT.base); m.castShadow = true; m.receiveShadow = true; m.userData.ownGeom = true; grp.add(m); }
    if (portals.length) {
      const { geom } = portalModel();
      for (const [x, z, d] of portals) {
        const m = new THREE.Mesh(geom, MAT.base);
        m.position.set(x, 0, z);
        m.rotation.y = Math.atan2(DIRS[d][0], DIRS[d][1]);
        m.castShadow = true;
        grp.add(m);
      }
    }
  }

  // ===== 駅 =====
  buildStations() {
    const grp = this.clearGroup('stations');
    for (const st of this.game.s.stations) {
      const { geom, glow } = stationModel(st.level);
      const o = new THREE.Group();
      const m = new THREE.Mesh(geom, MAT.base); m.castShadow = true; m.receiveShadow = true;
      o.add(m);
      if (glow) { const gm = new THREE.Mesh(glow, MAT.glow); gm.castShadow = true; o.add(gm); }
      o.position.set(st.i + 0.5, 0, st.j + 0.5);
      o.rotation.y = st.axis === 0 ? 0 : Math.PI / 2;
      o.userData.station = st.id;
      grp.add(o);
    }
    this.syncLabels();
  }

  // ===== 施設 =====
  buildFacilities() {
    const grp = this.clearGroup('facilities');
    this.spinners = this.spinners.filter(s => s.kind !== 'f');
    for (const f of this.game.s.facilities) {
      const def = FACILITIES[f.type];
      const o = new THREE.Group();
      const { geom, glow } = facilityModel(f.type);
      const m = new THREE.Mesh(geom, MAT.base); m.castShadow = true; m.receiveShadow = true; o.add(m);
      if (glow) o.add(new THREE.Mesh(glow, MAT.glow));
      const sp = facilitySpinner(f.type);
      if (sp) {
        const piv = new THREE.Group();
        piv.position.set(...sp.pos);
        piv.add(new THREE.Mesh(sp.geom, MAT.base)); if (sp.glow) piv.add(new THREE.Mesh(sp.glow, MAT.glow));
        piv.children[0].castShadow = true;
        o.add(piv);
        this.spinners.push({ obj: piv, axis: sp.axis, speed: sp.speed, kind: 'f' });
      }
      const cx = f.i + f.size / 2, cz = f.j + f.size / 2;
      o.position.set(cx, 0, cz);
      const st = this.game.station(f.station);
      if (st) {
        const dx = st.i + 0.5 - cx, dz = st.j + 0.5 - cz;
        const ang = Math.atan2(dx, dz);
        o.rotation.y = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
      }
      // アイコン
      geom.computeBoundingBox();
      const top = Math.max(geom.boundingBox.max.y, sp ? sp.pos[1] + 0.7 : 0);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(def.icon), transparent: true, depthWrite: false }));
      spr.position.set(cx, top + 0.38, cz);
      spr.scale.set(0.42, 0.42, 1);
      spr.userData.icon = true;
      grp.add(o); grp.add(spr);
    }
  }

  buildLandmarks() {
    const grp = this.clearGroup('landmarks');
    this.spinners = this.spinners.filter(s => s.kind !== 'l');
    this.steamSources = [];
    for (const l of this.game.world.landmarks) {
      const o = new THREE.Group();
      const { geom, glow } = landmarkModel(l.type);
      const m = new THREE.Mesh(geom, MAT.base); m.castShadow = true; m.receiveShadow = true; o.add(m);
      if (glow) o.add(new THREE.Mesh(glow, MAT.glow));
      const sp = landmarkSpinner(l.type);
      if (sp) {
        const piv = new THREE.Group(); piv.position.set(...sp.pos);
        piv.add(new THREE.Mesh(sp.geom, MAT.base)); piv.children[0].castShadow = true;
        o.add(piv);
        this.spinners.push({ obj: piv, axis: sp.axis, speed: sp.speed, kind: 'l' });
      }
      const cx = l.i + l.size / 2, cz = l.j + l.size / 2;
      o.position.set(cx, 0, cz);
      o.rotation.y = ((l.i * 7 + l.j * 3) % 4) * Math.PI / 2;
      if (l.type === 'onsen') this.steamSources.push([cx + 0.3 * Math.cos(o.rotation.y) + 0.3 * Math.sin(o.rotation.y), 0.1, cz - 0.3 * Math.sin(o.rotation.y) + 0.3 * Math.cos(o.rotation.y)]);
      if (l.type === 'lighthouse') this.lighthouse = { x: cx, z: cz };
      grp.add(o);
      const lab = document.createElement('div');
      lab.className = 'lm-label';
      lab.innerHTML = `<span>${LANDMARKS[l.type].icon}</span>${l.name}`;
      this.labelLayer.appendChild(lab);
      this.labels.set('l' + l.id, { el: lab, x: cx, y: 1.6, z: cz, kind: 'landmark' });
    }
  }

  // ===== 列車 =====
  syncTrains() {
    const g = this.game;
    const grp = this.groups.trains;
    const alive = new Set();
    for (const tr of g.s.trains) {
      alive.add(tr.id);
      let obj = this.trainObjs.get(tr.id);
      if (obj && obj.cars !== tr.cars) { grp.remove(obj.group); obj = null; }
      if (!obj) {
        const group = new THREE.Group();
        const def = TRAINS[tr.type];
        const cars = [];
        for (let k = 0; k < tr.cars; k++) {
          let kind;
          if (def.style === 'steam') kind = k === 0 ? 'loco' : 'coach';
          else kind = (k === 0 || k === tr.cars - 1) ? 'head' : 'mid';
          const { geom, glow } = carModel(tr.type, kind);
          const c = new THREE.Group();
          const m = new THREE.Mesh(geom, MAT.base); m.castShadow = true; m.userData.train = tr.id;
          c.add(m);
          if (glow) { const gm = new THREE.Mesh(glow, MAT.glow); gm.userData.train = tr.id; c.add(gm); }
          c.userData.flip = (def.style !== 'steam' && k === tr.cars - 1 && tr.cars > 1);
          group.add(c);
          cars.push(c);
        }
        grp.add(group);
        obj = { group, carsObj: cars, cars: tr.cars, smokeT: 0 };
        this.trainObjs.set(tr.id, obj);
      }
    }
    for (const [id, obj] of this.trainObjs) if (!alive.has(id)) { grp.remove(obj.group); this.trainObjs.delete(id); }
  }

  updateTrains(dt) {
    const g = this.game;
    const pose = {};
    for (const tr of g.s.trains) {
      const obj = this.trainObjs.get(tr.id);
      if (!obj) continue;
      for (let k = 0; k < obj.carsObj.length; k++) {
        const c = obj.carsObj[k];
        if (!g.carPose(tr, k, pose)) { c.visible = false; continue; }
        const ti = Math.floor(pose.x), tj = Math.floor(pose.z);
        const inTunnel = inb(ti, tj) && g.world.tiles[idx(ti, tj)] === T.MOUNTAIN;
        c.visible = !inTunnel;
        c.position.set(pose.x, 0.045, pose.z);
        c.rotation.y = pose.rot + (c.userData.flip ? Math.PI : 0);
        if (k === 0 && TRAINS[tr.type].style === 'steam' && tr.state === 'run' && !inTunnel) {
          obj.smokeT -= dt * (0.6 + tr.v * 0.6);
          if (obj.smokeT <= 0) {
            obj.smokeT = 0.16;
            const fx = Math.sin(c.rotation.y), fz = Math.cos(c.rotation.y);
            this.spawn('smoke', pose.x + fx * 0.17, 0.42, pose.z + fz * 0.17);
          }
        }
      }
    }
  }

  // ===== ラベル =====
  syncLabels() {
    const g = this.game;
    const alive = new Set();
    for (const st of g.s.stations) {
      const key = 's' + st.id; alive.add(key);
      let l = this.labels.get(key);
      if (!l) {
        const el = document.createElement('div');
        el.className = 'st-label';
        el.innerHTML = '<div class="st-name"></div><div class="st-wait"><div class="st-bar"><i></i></div><span></span></div>';
        el.dataset.station = st.id;
        this.labelLayer.appendChild(el);
        l = { el, kind: 'station', id: st.id };
        this.labels.set(key, l);
      }
      l.x = st.i + 0.5; l.z = st.j + 0.5; l.y = 0.9 + st.level * 0.2;
      const routes = g.s.routes.filter(r => r.stops.includes(st.id));
      l.el.querySelector('.st-name').innerHTML = routes.map(r => `<b style="background:${r.color}"></b>`).join('') + st.name;
    }
    for (const [key, l] of this.labels) if (l.kind === 'station' && !alive.has(key)) { l.el.remove(); this.labels.delete(key); }
  }

  updateLabels() {
    const cam = this.camera;
    const w = window.innerWidth, h = window.innerHeight;
    const dist = cam.position.distanceTo(this.controls.target);
    const g = this.game;
    const v = this.tmpV;
    for (const l of this.labels.values()) {
      v.set(l.x, l.y, l.z).project(cam);
      const vis = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 && !this.hideLabels;
      if (l.kind === 'landmark' && dist > 55) { l.el.style.display = 'none'; continue; }
      if (!vis) { l.el.style.display = 'none'; continue; }
      l.el.style.display = '';
      l.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
      if (l.kind === 'station' && g) {
        const st = g.station(l.id);
        if (!st) continue;
        const cap = STATION_LEVELS[st.level].cap;
        const r = clamp(st.waiting / cap, 0, 1);
        const key = Math.round(st.waiting) + '|' + st._served;
        if (l.last !== key) {
          l.last = key;
          const bar = l.el.querySelector('.st-bar i');
          bar.style.width = (r * 100).toFixed(0) + '%';
          bar.style.background = r > 0.85 ? '#ff5a4f' : r > 0.55 ? '#ffb020' : '#4cc46a';
          l.el.querySelector('.st-wait span').textContent = st._served ? `${Math.floor(st.waiting)}人` : '未開業';
          l.el.classList.toggle('full', r > 0.95);
        }
        l.el.classList.toggle('compact', dist > 50);
      }
    }
    // 浮かぶ数字
    for (let n = this.floats.length - 1; n >= 0; n--) {
      const f = this.floats[n];
      f.t += this.lastDt;
      if (f.t > 1.6) { f.el.remove(); this.floats.splice(n, 1); continue; }
      v.set(f.x, f.y, f.z).project(cam);
      if (v.z >= 1) { f.el.style.display = 'none'; continue; }
      f.el.style.display = '';
      const rise = f.t * 34;
      f.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h - rise}px) translate(-50%, -50%) scale(${f.t < 0.15 ? 0.6 + f.t * 2.7 : 1})`;
      f.el.style.opacity = f.t > 1.1 ? String(1 - (f.t - 1.1) / 0.5) : '1';
    }
  }

  addFloat({ x, y, z, text, kind }) {
    if (this.floats.length > 40) { const f = this.floats.shift(); f.el.remove(); }
    const el = document.createElement('div');
    el.className = 'float ' + (kind || '');
    el.textContent = text;
    this.labelLayer.appendChild(el);
    this.floats.push({ el, x, y, z, t: 0 });
    if (kind === 'fare') this.spawn('coin', x, y - 0.4, z);
  }

  // ===== パーティクル =====
  initParticles() {
    this.pGroup = new THREE.Group();
    this.scene.add(this.pGroup);
    this.pMat = {
      smoke: new THREE.SpriteMaterial({ map: softCircleTexture(), color: 0xe8e8e8, transparent: true, depthWrite: false }),
      dust: new THREE.SpriteMaterial({ map: softCircleTexture(), color: 0xd8c3a0, transparent: true, depthWrite: false }),
      coin: new THREE.SpriteMaterial({ map: softCircleTexture(), color: 0xffe066, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      steam: new THREE.SpriteMaterial({ map: softCircleTexture(), color: 0xffffff, transparent: true, depthWrite: false }),
    };
    this.pool = [];
  }
  spawn(type, x, y, z, vx = 0, vy = 0, vz = 0) {
    let p = this.pool.find(q => !q.alive);
    if (!p) {
      if (this.pool.length > 260) return;
      const s = new THREE.Sprite(this.pMat.smoke.clone());
      this.pGroup.add(s);
      p = { s, alive: false };
      this.pool.push(p);
    }
    const base = this.pMat[type];
    p.s.material.color.copy(base.color); p.s.material.blending = base.blending; p.s.material.map = base.map;
    p.alive = true; p.type = type; p.t = 0;
    p.s.visible = true;
    p.s.position.set(x, y, z);
    if (type === 'smoke') { p.life = 1.6; p.v = [vx + (Math.random() - 0.5) * 0.1, 0.45 + vy, vz + (Math.random() - 0.5) * 0.1]; p.s0 = 0.12; p.s1 = 0.55; p.op = 0.75; }
    else if (type === 'steam') { p.life = 2.2; p.v = [(Math.random() - 0.5) * 0.08, 0.3, (Math.random() - 0.5) * 0.08]; p.s0 = 0.12; p.s1 = 0.6; p.op = 0.45; }
    else if (type === 'dust') { p.life = 0.9; p.v = [vx, vy, vz]; p.s0 = 0.2; p.s1 = 0.7; p.op = 0.8; }
    else if (type === 'coin') { p.life = 0.7; p.v = [vx, 0.8 + vy, vz]; p.s0 = 0.5; p.s1 = 0.05; p.op = 0.9; }
  }
  burst(x, z) {
    for (let n = 0; n < 16; n++) {
      const a = n / 16 * Math.PI * 2;
      this.spawn('dust', x, 0.15, z, Math.cos(a) * 1.2, 0.3 + Math.random() * 0.4, Math.sin(a) * 1.2);
    }
  }
  sparkle(x, z) {
    for (let n = 0; n < 24; n++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.8;
      this.spawn('coin', x + Math.cos(a) * r, 0.5 + Math.random() * 1.2, z + Math.sin(a) * r, Math.cos(a) * 0.5, Math.random() * 0.8, Math.sin(a) * 0.5);
    }
  }
  updateParticles(dt) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.t += dt;
      const f = p.t / p.life;
      if (f >= 1) { p.alive = false; p.s.visible = false; continue; }
      if (p.type === 'dust') { p.v[0] *= 0.92; p.v[2] *= 0.92; p.v[1] -= dt * 0.5; }
      p.s.position.x += p.v[0] * dt; p.s.position.y += p.v[1] * dt; p.s.position.z += p.v[2] * dt;
      const sc = lerp(p.s0, p.s1, Math.sqrt(f));
      p.s.scale.set(sc, sc, sc);
      p.s.material.opacity = p.op * (1 - f);
    }
  }

  // ===== 天気（桜吹雪・雪） =====
  initWeather() {
    const n = 500;
    const g = new THREE.BufferGeometry();
    this.wPos = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { this.wPos[k * 3] = (Math.random() - 0.5) * 40; this.wPos[k * 3 + 1] = Math.random() * 14; this.wPos[k * 3 + 2] = (Math.random() - 0.5) * 40; }
    g.setAttribute('position', new THREE.BufferAttribute(this.wPos, 3));
    this.weather = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, map: softCircleTexture(), transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.9 }));
    this.weather.frustumCulled = false;
    this.weather.visible = false;
    this.scene.add(this.weather);
  }
  updateWeather(dt, season) {
    const on = season === 'winter' || season === 'spring';
    this.weather.visible = on;
    if (!on) return;
    this.weather.material.color.setHex(season === 'winter' ? 0xffffff : 0xffb7d0);
    this.weather.material.size = season === 'winter' ? 0.13 : 0.1;
    const t = this.controls.target;
    this.weather.position.set(t.x, 0, t.z);
    const P = this.wPos;
    const fall = season === 'winter' ? 1.0 : 0.6;
    for (let k = 0; k < P.length / 3; k++) {
      P[k * 3 + 1] -= dt * fall * (0.7 + (k % 5) * 0.1);
      P[k * 3] += Math.sin(this.time * 0.8 + k) * dt * 0.3;
      if (P[k * 3 + 1] < 0) { P[k * 3 + 1] = 14; P[k * 3] = (Math.random() - 0.5) * 40; P[k * 3 + 2] = (Math.random() - 0.5) * 40; }
    }
    this.weather.geometry.attributes.position.needsUpdate = true;
  }

  // ===== 昼夜 =====
  applySky(p, season) {
    let a = SKY_KEYS[0], b = SKY_KEYS[1];
    for (let n = 0; n < SKY_KEYS.length - 1; n++) if (p >= SKY_KEYS[n].p && p <= SKY_KEYS[n + 1].p) { a = SKY_KEYS[n]; b = SKY_KEYS[n + 1]; break; }
    const t = (p - a.p) / Math.max(1e-6, b.p - a.p);
    lerpHex(a.sky, b.sky, t, this.skyUniforms.top.value);
    lerpHex(a.hor, b.hor, t, this.skyUniforms.hor.value);
    this.scene.fog.color.copy(this.skyUniforms.hor.value);
    lerpHex(a.sun, b.sun, t, this.sun.color);
    this.sun.intensity = lerp(a.si, b.si, t);
    lerpHex(a.hs, b.hs, t, this.hemi.color);
    lerpHex(a.hg, b.hg, t, this.hemi.groundColor);
    this.hemi.intensity = lerp(a.hi, b.hi, t);
    const glow = lerp(a.glow, b.glow, t);
    MAT.glow.emissiveIntensity = glow * 1.6;
    this.nightness = glow;
    this.bloom.strength = lerp(a.bloom, b.bloom, t);
    const elev = lerp(a.elev, b.elev, t) * Math.PI / 180;
    const az = 0.8 + p * 2.2;
    this.sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
    // 季節
    const tint = { spring: [1.04, 1.06, 0.98], summer: [1, 1.02, 0.96], autumn: [1.16, 0.98, 0.72], winter: [0.98, 0.98, 1.02] }[season] || [1, 1, 1];
    this.uTint.value.setRGB(...tint);
    const targetSnow = season === 'winter' ? 0.82 : 0;
    this.uSnow.value += (targetSnow - this.uSnow.value) * 0.02;
  }

  // ===== オーバーレイ =====
  clearOverlay() {
    for (const o of [...this.overlay.children]) { this.overlay.remove(o); if (o.userData.ownGeom) o.geometry.dispose(); }
  }
  setGridVisible(v) { if (this.grid) this.grid.visible = v; }

  ribbonMesh(pts2, width, color, y = 0.09, opacity = 0.85) {
    const p = [];
    for (let n = 0; n < pts2.length - 1; n++) {
      const [x0, z0] = pts2[n], [x1, z1] = pts2[n + 1];
      let tx = x1 - x0, tz = z1 - z0; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = tz * width / 2, nz = -tx * width / 2;
      p.push(x0 + nx, y, z0 + nz, x1 - nx, y, z1 - nz, x1 + nx, y, z1 + nz, x0 + nx, y, z0 + nz, x0 - nx, y, z0 - nz, x1 - nx, y, z1 - nz);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.userData.ownGeom = true; m.renderOrder = 5;
    return m;
  }

  tileQuad(i, j, color, opacity = 0.45, size = 1) {
    const g = new THREE.PlaneGeometry(size * 0.96, size * 0.96);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(i + size / 2, 0.06, j + size / 2);
    m.userData.ownGeom = true; m.renderOrder = 4;
    return m;
  }

  ring(x, z, r, color, opacity = 0.5) {
    const g = new THREE.RingGeometry(r - 0.08, r, 64);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.07, z);
    m.userData.ownGeom = true; m.renderOrder = 4;
    const g2 = new THREE.CircleGeometry(r - 0.08, 64);
    const m2 = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacity * 0.18, depthWrite: false }));
    m2.rotation.x = -Math.PI / 2; m2.position.set(x, 0.065, z); m2.userData.ownGeom = true;
    const grp = new THREE.Group(); grp.add(m, m2);
    return grp;
  }

  ghostModel(geom, ok) {
    const m = new THREE.Mesh(geom, ok ? MAT.ghostOk : MAT.ghostNg);
    m.renderOrder = 6;
    return m;
  }

  // ===== ピック =====
  ndc(cx, cy) { const r = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); }
  pickGround(cx, cy) {
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, p)) return null;
    return { x: p.x, z: p.z, i: Math.floor(p.x), j: Math.floor(p.z) };
  }
  pickTrain(cx, cy) {
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const hits = this.raycaster.intersectObjects(this.groups.trains.children, true);
    for (const h of hits) if (h.object.userData.train && h.object.parent.visible) return h.object.userData.train;
    return null;
  }

  // ===== 毎フレーム =====
  update(dt) {
    this.lastDt = dt;
    this.time += dt;
    this.uTime.value = this.time;
    const g = this.game;
    if (!g) return;
    if (this.dirty.roads) { this.dirty.roads = false; this.buildRoads(); }
    if (this.dirty.trees) { this.dirty.trees = false; this.buildTrees(); }
    if (this.dirty.buildings) { this.dirty.buildings = false; this.buildBuildings(); }
    if (this.dirty.track) { this.dirty.track = false; this.buildTrack(); }
    if (this.dirty.stations) { this.dirty.stations = false; this.buildStations(); }
    if (this.dirty.facilities) { this.dirty.facilities = false; this.buildFacilities(); }
    if (this.dirty.trains) { this.dirty.trains = false; this.syncTrains(); }

    // カメラ
    if (this.autoOrbit) {
      const c = this.controls;
      const off = this.camera.position.clone().sub(c.target);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.05);
      this.camera.position.copy(c.target).add(off);
    }
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt * 2.2);
      const e = 1 - Math.pow(1 - f.t, 3);
      const nx = lerp(f.sx, f.x, e), nz = lerp(f.sz, f.z, e);
      const c = this.controls;
      const dx = nx - c.target.x, dz = nz - c.target.z;
      c.target.x += dx; c.target.z += dz; this.camera.position.x += dx; this.camera.position.z += dz;
      if (f.t >= 1) this.fly = null;
    }
    this.controls.update();
    const t = this.controls.target;
    const cx = clamp(t.x, 0, N), cz = clamp(t.z, 0, N);
    if (cx !== t.x || cz !== t.z) { const dx = cx - t.x, dz = cz - t.z; t.x = cx; t.z = cz; this.camera.position.x += dx; this.camera.position.z += dz; }

    // 光と季節
    const p = this.dayNight && !this.autoOrbit ? g.dayPhase() : (this.autoOrbit ? 0.25 : 0.3);
    const season = g.season();
    this.applySky(p, season);
    const dist = this.camera.position.distanceTo(t);
    const sb = clamp(dist * 0.75, 14, 48);
    const sc = this.sun.shadow.camera;
    if (sc.right !== sb) { sc.left = -sb; sc.right = sb; sc.top = sb; sc.bottom = -sb; sc.near = 1; sc.far = 140; sc.updateProjectionMatrix(); }
    this.sun.target.position.set(t.x, 0, t.z);
    this.sun.position.set(t.x + this.sunDir.x * 50, this.sunDir.y * 50, t.z + this.sunDir.z * 50);
    this.sky.position.copy(this.camera.position);

    this.updateTrains(dt);
    for (const s of this.spinners) s.obj.rotation[s.axis] += dt * s.speed;
    // 温泉の湯気
    this.steamT = (this.steamT || 0) - dt;
    if (this.steamT <= 0 && this.steamSources) { this.steamT = 0.35; for (const [x, y, z] of this.steamSources) this.spawn('steam', x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3); }
    this.updateParticles(dt);
    this.updateWeather(dt, season);
    // アイコンの表示
    const showIcons = dist < 42;
    for (const o of this.groups.facilities.children) if (o.userData.icon) { o.visible = showIcons; o.position.y += Math.sin(this.time * 2 + o.position.x) * 0.0015; }
    this.updateLabels();

    if (this.quality === 'high') this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}
