import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ------------------------------------------------------------------ *
 *  海盗要塞 3D 试看 Demo
 *  只做视角、模型、镜头与开炮演示；不是完整答题游戏。
 *  所有模型来自 Kenney Pirate Kit 2.1 (CC0)，由 build-demo.cjs 内嵌。
 * ------------------------------------------------------------------ */

const MODELS = window.DEMO_MODELS || {};
const TEXTURE_URL = window.DEMO_TEXTURE || '';

const app = document.getElementById('app');
const canvas = document.getElementById('scene');
const loading = document.getElementById('loading');
const loadingText = document.getElementById('loadingText');
const errorBox = document.getElementById('error');
const calloutEl = document.getElementById('callout');
const rotateBtn = document.getElementById('rotateBtn');

const ISLAND_X = 11.3;
const ISLAND_Z = -1.2;
const ISLAND_TOP = 1.95;
const FORT_SCALE = 0.86;
const SHIP_BASE_Y = 0.08;

const TEAM = {
  red: {
    name: '红方',
    css: '#ff8a75',
    ring: 0xff7362,
    stoneTint: 0xff9e8c,
    flag: 0xff6b54,
    gateLight: 0xff7d5a,
    shipTint: 0xffb09c,
  },
  blue: {
    name: '蓝方',
    css: '#8ed3ff',
    ring: 0x59b8ff,
    stoneTint: 0x8fc5ff,
    flag: 0x49b6ff,
    gateLight: 0x72c3ff,
    shipTint: 0x9fd0ff,
  },
};

// 小兵的视觉模型与说明；真实数值规则沿用原游戏。
const TIERS = {
  steady: { label: '铁甲船', model: 'ship-pirate-small', scale: 0.41, tail: '稳守 · 20 秒' },
  assault: { label: '快帆船', model: 'ship-pirate-medium', scale: 0.365, tail: '强攻 · 14 秒' },
  raid: { label: '重炮船', model: 'ship-pirate-large', scale: 0.29, tail: '奇袭 · 9 秒' },
};

const HOME = {
  red: new THREE.Vector3(-4.6, SHIP_BASE_Y, 4.9),
  blue: new THREE.Vector3(4.6, SHIP_BASE_Y, 4.9),
};
const FIRE_POINT = {
  red: new THREE.Vector3(-0.55, SHIP_BASE_Y, 2.75),
  blue: new THREE.Vector3(0.55, SHIP_BASE_Y, 2.75),
};
const SHIP_YAW = { red: Math.PI / 2, blue: -Math.PI / 2 };

const state = {
  ready: false,
  busy: false,
  shipTier: 'assault',
  view: 'overview',
  autoRotate: false,
  hits: 0,
  error: null,
};

const templates = {};
let renderer;
let camera;
let controls;
let world = null;
let waterMesh;
let waterBase = null;
let cameraTween = null;
let frozen = false;

const forts = {};
const ships = {};
const tags = {};
const motions = [];
const projectiles = [];
const particles = [];
const flashes = [];
let calloutTimer = 0;

const clockStart = performance.now();

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function easeInOut(k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function showFatal(err) {
  state.error = err && err.message ? err.message : String(err);
  if (loading) loading.hidden = true;
  if (errorBox) {
    errorBox.hidden = false;
    errorBox.textContent = '3D 场景启动失败：' + state.error + '（请使用支持 WebGL 的桌面浏览器）';
  }
}

/* ----------------------------- 加载模型 ----------------------------- */

async function loadTemplates() {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (/colormap\.png/i.test(url)) return TEXTURE_URL;
    return url;
  });
  const loader = new GLTFLoader(manager);
  const names = Object.keys(MODELS);
  let loaded = 0;
  const entries = await Promise.all(names.map(async (name) => {
    const gltf = await loader.parseAsync(base64ToArrayBuffer(MODELS[name]), '');
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = true;
      }
    });
    loaded += 1;
    if (loadingText) loadingText.textContent = `正在搭建海盗岛… ${Math.round(loaded / names.length * 100)}%`;
    return [name, gltf.scene];
  }));
  for (const [name, root] of entries) templates[name] = root;
}

function cloneModel(name) {
  const src = templates[name];
  if (!src) throw new Error('未知模型：' + name);
  const root = src.clone(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
    else if (o.material) o.material = o.material.clone();
  });
  return root;
}

function tintObject(root, hex, strength = 0.5) {
  const target = new THREE.Color(hex);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m && m.color) m.color.lerp(target, strength);
    }
  });
}

// 把模型按“底边落在 parent 的 local y=bottomY 上”放进 parent。
function addModel(name, parent, x, bottomY, z, scale = 1, opts = {}) {
  const obj = cloneModel(name);
  obj.scale.setScalar(scale);
  obj.position.set(x, 0, z);
  obj.rotation.y = opts.ry || 0;
  if (opts.rz) obj.rotation.z = opts.rz;
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  obj.position.y += bottomY - box.min.y;
  if (opts.tint) tintObject(obj, opts.tint, opts.tintStrength ?? 0.5);
  parent.add(obj);
  return obj;
}

/* ----------------------------- 天空与海面 ----------------------------- */

function buildSky() {
  const skyUniforms = {
    uTop: { value: new THREE.Color('#06142f') },
    uMid: { value: new THREE.Color('#343776') },
    uHorizon: { value: new THREE.Color('#ff9b66') },
    uSunDir: { value: new THREE.Vector3(-0.34, 0.115, -0.93).normalize() },
    uSunColor: { value: new THREE.Color('#ffd29b') },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      #include <common>
      void main() {
        float h = vDir.y;
        vec3 c = mix(uHorizon, uMid, smoothstep(-0.015, 0.17, h));
        c = mix(c, uTop, smoothstep(0.12, 0.58, h));
        float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        c += uSunColor * (pow(s, 14.0) * 0.20 + pow(s, 80.0) * 0.55 + pow(s, 650.0) * 1.5);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(130, 40, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

function buildStars(scene) {
  const N = 260;
  const positions = new Float32Array(N * 3);
  for (let i = 0; i < N; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = rand(0.25, 1.35);
    const r = 120;
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.cos(phi) * r + 8;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffe7ba,
    size: 1.4,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(geom, mat);
  stars.renderOrder = -9;
  scene.add(stars);
}

function buildOcean(scene) {
  // 海面自带低频波浪，顶点每帧更新；用 flatShading 得到低模折光。
  const geom = new THREE.PlaneGeometry(120, 86, 76, 52);
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, 0, -8);
  waterBase = Float32Array.from(geom.attributes.position.array);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1e5d7b,
    roughness: 0.27,
    metalness: 0.18,
    flatShading: true,
    emissive: 0x061525,
    emissiveIntensity: 0.35,
  });
  waterMesh = new THREE.Mesh(geom, mat);
  waterMesh.position.y = 0;
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);

  // 远处岛屿剪影，增加纵深。
  const silhouetteMat = new THREE.MeshBasicMaterial({ color: 0x1e264c });
  const spots = [-34, 13, -13, 37, -45];
  spots.forEach((x, i) => {
    const w = [11, 8, 6, 10, 14][i];
    const h = [9, 5, 4, 7, 12][i];
    const cone = new THREE.Mesh(new THREE.ConeGeometry(w, h, 5, 1), silhouetteMat);
    cone.position.set(x, h / 2 - 0.6, -48 - (i % 2) * 6);
    cone.rotation.y = i * 0.7;
    scene.add(cone);
  });
}

/* ----------------------------- 岛屿与要塞 ----------------------------- */

function cxOf(side) {
  return side === 'red' ? -ISLAND_X : ISLAND_X;
}

function buildIsland(side) {
  const team = TEAM[side];
  const cx = cxOf(side);
  const island = new THREE.Group();
  island.position.set(cx, 0, ISLAND_Z);
  island.name = side + '-island';

  // 悬崖
  const cliff = new THREE.Mesh(
    new THREE.CylinderGeometry(7.05, 7.85, 2.25, 16, 2),
    new THREE.MeshStandardMaterial({ color: 0x454258, roughness: 0.94, metalness: 0.02, flatShading: true }),
  );
  cliff.position.y = 0.28;
  cliff.scale.z = 0.78;
  cliff.castShadow = true;
  cliff.receiveShadow = true;
  island.add(cliff);

  // 沙岸
  const sand = new THREE.Mesh(
    new THREE.CylinderGeometry(6.55, 7.05, 0.46, 16, 1),
    new THREE.MeshStandardMaterial({ color: 0xd9a463, roughness: 0.95, flatShading: true }),
  );
  sand.position.y = 1.42;
  sand.scale.z = 0.78;
  sand.castShadow = true;
  sand.receiveShadow = true;
  island.add(sand);

  // 草地顶层
  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(5.72, 6.28, 0.36, 16, 1),
    new THREE.MeshStandardMaterial({ color: 0x3c7859, roughness: 0.96, flatShading: true }),
  );
  grass.position.y = 1.78;
  grass.scale.z = 0.78;
  grass.castShadow = true;
  grass.receiveShadow = true;
  island.add(grass);

  // 水边的白浪圈
  const foam = new THREE.Mesh(
    new THREE.RingGeometry(7.25, 7.72, 64),
    new THREE.MeshBasicMaterial({ color: 0xb6e8f4, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = 0.055;
  foam.scale.y = 0.78;
  island.add(foam);

  // 队伍色环绕光圈（Demo 的队伍识别辅助）
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(4.93, 0.085, 8, 96),
    new THREE.MeshBasicMaterial({ color: team.ring, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.975;
  ring.scale.y = 0.78;
  island.add(ring);

  return island;
}

function buildFort(side, island) {
  const team = TEAM[side];
  const root = new THREE.Group();
  root.name = side + '-fort';
  root.position.set(0, ISLAND_TOP, 0.25);
  root.rotation.y = side === 'red' ? Math.PI / 2 : -Math.PI / 2;
  root.scale.setScalar(FORT_SCALE);
  island.add(root);

  const stone = { tint: team.stoneTint, tintStrength: 0.62 };

  // 城门 + 两侧城墙
  addModel('castle-gate', root, 0, 0, 0.55, 0.92, stone);
  addModel('castle-wall', root, -2.78, 0, 0.55, 0.92, stone);
  addModel('castle-wall', root, 2.78, 0, 0.55, 0.92, stone);

  // 主塔（最高）+ 两座侧塔
  addModel('tower-complete-large', root, 0, 0, -2.65, 0.90, stone);
  addModel('tower-complete-small', root, -4.42, 0, 0.36, 0.82, stone);
  addModel('tower-complete-small', root, 4.42, 0, 0.36, 0.82, stone);

  // 后排小瞭望塔，给城堡更多轮廓层次
  addModel('tower-watch', root, -2.8, 0, -4.25, 0.72, stone);
  addModel('tower-watch', root, 2.8, 0, -4.25, 0.72, stone);

  // 旗帜：主塔挂海盗旗，两侧角楼与城门挂队伍色旗。
  // 把旗杆底部插进塔顶一点，避免透视下看起来悬空。
  addModel('flag-pirate', root, 0, 8.78, -2.65, 0.95);
  addModel('flag-high', root, -4.42, 5.55, 0.36, 0.76, { tint: team.flag, tintStrength: 0.92 });
  addModel('flag-high', root, 4.42, 5.55, 0.36, 0.76, { tint: team.flag, tintStrength: 0.92 });
  addModel('flag-pennant', root, 0, 4.68, 0.55, 0.86, { tint: team.flag, tintStrength: 0.92 });

  // 城门前两侧的大炮与杂物
  addModel('cannon-mobile', root, 2.12, 0, 2.04, 0.70, { ry: 0.10 });
  addModel('cannon', root, -2.12, 0, 2.04, 0.70, { ry: -0.06 });
  addModel('barrel', root, -3.10, 0, 1.95, 0.42);
  addModel('crate', root, 3.10, 0, 1.95, 0.40);
  addModel('chest', root, -1.95, 0, 2.52, 0.34, { ry: 0.35 });

  // 门前暖光（真实点光源，给城门和前沿一点暖色）
  const gateLight = new THREE.PointLight(team.gateLight, 18, 9, 2);
  gateLight.position.set(0, 2.3, 2.3);
  root.add(gateLight);

  forts[side] = {
    root,
    baseX: root.position.x,
    baseY: root.position.y,
    baseZ: root.position.z,
    shakeStart: -1,
    shakePower: 0,
    labelAnchor: new THREE.Vector3(cxOf(side), 12, ISLAND_Z),
    hitPoint: new THREE.Vector3(cxOf(side) + (side === 'red' ? 1.65 : -1.65), 4.85, ISLAND_Z + 0.2),
  };

  // 岛上装饰：棕榈、岩礁、码头小船
  const m = side === 'red' ? 1 : -1; // 让朝内一侧的布景镜像
  addModel('palm-detailed-straight', island, -4.25 * m, 1.93, 2.55, 0.94, { ry: 0.23 * m });
  addModel('palm-bend', island, 4.2 * m, 1.93, 2.35, 0.86, { ry: -0.32 * m });
  addModel('palm-detailed-straight', island, 4.85 * m, 1.93, -1.35, 0.72, { ry: 0.5 * m });
  addModel('rocks-b', island, 6.35 * m, 0.42, 2.9, 0.60, { ry: 0.7 * m });
  addModel('rocks-c', island, -6.1 * m, 0.36, 2.5, 0.55, { ry: 0.2 * m });
  addModel('structure-platform-dock', island, 5.3 * m, 0.52, 4.15, 1.1, { ry: 0.08 * m });
  addModel('boat-row-small', island, 7.05 * m, 0.08, 4.4, 0.42, { ry: 0.9 * m + 1.2 });
  addModel('barrel', island, 3.6 * m, 1.93, 3.0, 0.42);
  addModel('crate', island, 2.75 * m, 1.93, 3.1, 0.40, { ry: 0.25 * m });
}

/* ----------------------------- 3D 小兵：战船 ----------------------------- */

function createShip(side) {
  const root = new THREE.Group();
  root.name = side + '-ship';
  root.position.copy(HOME[side]);
  root.rotation.y = SHIP_YAW[side];
  const holder = new THREE.Group();
  root.add(holder);
  world.add(root);
  ships[side] = { root, holder, model: null, topY: 4.2, phase: side === 'red' ? 0.6 : 2.2 };
  setShipModel(side);
}

function setShipModel(side) {
  const cfg = TIERS[state.shipTier];
  const ship = ships[side];
  while (ship.holder.children.length) ship.holder.remove(ship.holder.children[0]);
  const model = cloneModel(cfg.model);
  model.scale.setScalar(cfg.scale);
  model.position.y = cfg.scale; // 模型原点在底边下方 1 个单位
  tintObject(model, TEAM[side].shipTint, 0.46);
  ship.holder.add(model);
  ship.model = model;
  ship.topY = 9.95 * cfg.scale;
  const tag = tags[side + 'Ship'];
  if (tag) tag.textContent = cfg.label + ' · 小兵';
}

function setShipTier(key) {
  if (state.busy || !TIERS[key]) return;
  state.shipTier = key;
  for (const side of ['red', 'blue']) setShipModel(side);
  document.querySelectorAll('[data-ship]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.ship === key));
  });
}

/* ----------------------------- 相机与场景 ----------------------------- */

const VIEWS = {
  overview: { pos: new THREE.Vector3(0, 14.8, 37.5), target: new THREE.Vector3(0, 4.4, 0) },
  castle: { pos: new THREE.Vector3(0, 10.6, 27.8), target: new THREE.Vector3(0, 5.5, -1.2) },
  fleet: { pos: new THREE.Vector3(0, 5.2, 16.0), target: new THREE.Vector3(0, 2.8, 3.2) },
};

function buildScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x6b577a, 48, 150);
  world = scene;

  scene.add(buildSky());
  buildStars(scene);
  buildOcean(scene);

  const hemi = new THREE.HemisphereLight(0xa9c7ff, 0x3d2d3b, 1.35);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffca9f, 2.45);
  sun.position.set(-20, 26, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -30;
  sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -20;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x7da9ff, 0.75);
  fill.position.set(18, 10, -14);
  scene.add(fill);

  for (const side of ['red', 'blue']) {
    const island = buildIsland(side);
    scene.add(island);
    buildFort(side, island);
  }

  // 要塞标签锚点
  for (const side of ['red', 'blue']) {
    const f = forts[side];
    f.root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(f.root);
    f.labelAnchor.set((box.min.x + box.max.x) / 2, box.max.y + 0.55, (box.min.z + box.max.z) / 2);
  }

  camera = new THREE.PerspectiveCamera(38, app.clientWidth / app.clientHeight, 0.2, 240);
  camera.position.copy(VIEWS.overview.pos);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(app.clientWidth, app.clientHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  controls = new OrbitControls(camera, canvas);
  controls.target.copy(VIEWS.overview.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.72;
  controls.panSpeed = 0.7;
  controls.minDistance = 9.5;
  controls.maxDistance = 52;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI * 0.475;
  controls.autoRotateSpeed = 0.55;
  controls.update();
  controls.addEventListener('start', () => {
    if (!cameraTween) {
      state.view = null;
      updateViewButtons();
    }
  });

  createShip('red');
  createShip('blue');
}

/* ----------------------------- UI 状态 ----------------------------- */

function getTag(key) { return tags[key] || (tags[key] = document.querySelector(`[data-tag="${key}"]`)); }

function setCallout(text, ms = 0) {
  clearTimeout(calloutTimer);
  calloutEl.textContent = text;
  calloutEl.classList.add('show');
  if (ms > 0) {
    calloutTimer = setTimeout(() => calloutEl.classList.remove('show'), ms);
  }
}

function updateViewButtons() {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === state.view));
  });
}

function flyTo(name) {
  const view = VIEWS[name];
  if (!view) return;
  state.view = name;
  updateViewButtons();
  cameraTween = {
    start: performance.now(),
    dur: 1100,
    fromPos: camera.position.clone(),
    toPos: view.pos.clone(),
    fromTarget: controls.target.clone(),
    toTarget: view.target.clone(),
  };
  controls.enabled = false;
}

function setAutoRotate(value) {
  state.autoRotate = Boolean(value);
  controls.autoRotate = state.autoRotate;
  rotateBtn.setAttribute('aria-pressed', String(state.autoRotate));
  rotateBtn.textContent = '自动巡游：' + (state.autoRotate ? '开' : '关');
}

function setAttackDisabled(disabled) {
  document.querySelectorAll('[data-attack], [data-ship]').forEach((btn) => {
    btn.disabled = Boolean(disabled);
  });
}

function bindUi() {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => flyTo(btn.dataset.view));
  });
  document.querySelectorAll('[data-ship]').forEach((btn) => {
    btn.addEventListener('click', () => setShipTier(btn.dataset.ship));
  });
  document.querySelectorAll('[data-attack]').forEach((btn) => {
    btn.addEventListener('click', () => { attack(btn.dataset.attack); });
  });
  rotateBtn.addEventListener('click', () => setAutoRotate(!state.autoRotate));
  window.addEventListener('resize', onResize);
}

function onResize() {
  if (!renderer || !camera) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(app.clientWidth, app.clientHeight, false);
  camera.aspect = app.clientWidth / app.clientHeight;
  camera.updateProjectionMatrix();
}

/* ----------------------------- 开炮演示 ----------------------------- */

const glowCanvas = document.createElement('canvas');
glowCanvas.width = 128;
glowCanvas.height = 128;
{
  const g = glowCanvas.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,244,205,.95)');
  grad.addColorStop(0.5, 'rgba(255,183,90,.42)');
  grad.addColorStop(1, 'rgba(255,140,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
}
const glowTexture = new THREE.CanvasTexture(glowCanvas);
glowTexture.colorSpace = THREE.SRGBColorSpace;

function spawnFlash(pos, size, color, life) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.copy(pos);
  sprite.scale.setScalar(size);
  sprite.renderOrder = 5;
  world.add(sprite);
  flashes.push({ sprite, start: performance.now(), life, size });
}

function hitPointFor(side) {
  const base = forts[side].hitPoint;
  return new THREE.Vector3(base.x + rand(-0.28, 0.28), base.y + rand(-0.25, 0.3), base.z + rand(-0.65, 0.65));
}

function spawnProjectile(from, to, side, index) {
  const ball = cloneModel('cannon-ball');
  ball.scale.setScalar(0.21);
  ball.castShadow = true;
  ball.position.copy(from);
  // 给铁球加一点加色的橙光尾焰，远看也能在深蓝海面上找到炮弹。
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffb45a,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  aura.scale.setScalar(5.2);
  aura.renderOrder = 4;
  ball.add(aura);
  world.add(ball);
  const dur = 600 + index * 40 + rand(-30, 30);
  projectiles.push({
    mesh: ball, from: from.clone(), to: to.clone(), targetSide: side,
    start: performance.now(), dur, arc: 2.4 + index * 0.45 + rand(0, 0.45),
  });
  // 炮口火光
  spawnFlash(from, 1.8, 0xffbb66, 220);
}

let sparksGeom = null;

function impact(side, point) {
  state.hits += 1;
  spawnFlash(point, 5.6, 0xffc579, 260);
  spawnFlash(point, 2.2, 0xfff5dc, 140);

  // 闪光点光源：照出城墙轮廓
  const light = new THREE.PointLight(0xffb55c, 46, 16, 2);
  light.position.copy(point);
  world.add(light);
  flashes.push({ light, start: performance.now(), life: 210, size: 46 });

  // 小火星
  if (!sparksGeom) sparksGeom = new THREE.SphereGeometry(0.065, 5, 4);
  for (let i = 0; i < 9; i += 1) {
    const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xfff4cc : 0xffae4c });
    const m = new THREE.Mesh(sparksGeom, mat);
    m.position.copy(point);
    world.add(m);
    particles.push({
      mesh: m,
      vx: rand(-3.8, 3.8),
      vy: rand(1.6, 5.0),
      vz: rand(-2.6, 2.6),
      start: performance.now(),
      life: 430 + rand(0, 210),
    });
  }

  // 要塞震颤
  const f = forts[side];
  f.shakeStart = performance.now();
  f.shakePower = 0.21;

  // DOM 飘字
  const screen = projectToScreen(point);
  if (screen) {
    const num = document.createElement('span');
    num.className = 'hitnum';
    num.textContent = '-7';
    num.style.left = screen.x + 'px';
    num.style.top = screen.y + 'px';
    num.dataset.hitSide = side;
    app.appendChild(num);
    setTimeout(() => num.remove(), 900);
  }

  setCallout('命中！' + TEAM[side].name + '要塞  -7', 620);
}

function projectToScreen(v) {
  if (!camera) return null;
  const p = v.clone().project(camera);
  if (p.z < -1 || p.z > 1) return null;
  return { x: (p.x * 0.5 + 0.5) * app.clientWidth, y: (-p.y * 0.5 + 0.5) * app.clientHeight };
}

function moveShip(ship, x, z, ms) {
  return new Promise((resolve) => {
    motions.push({
      ship,
      fromX: ship.root.position.x,
      fromZ: ship.root.position.z,
      toX: x,
      toZ: z,
      start: performance.now(),
      ms,
      resolve,
    });
  });
}

async function attack(side) {
  if (state.busy || !state.ready) return;
  if (!['red', 'blue'].includes(side)) return;
  state.busy = true;
  setAttackDisabled(true);
  const cfg = TIERS[state.shipTier];
  const other = side === 'red' ? 'blue' : 'red';
  const ship = ships[side];
  const dir = side === 'red' ? 1 : -1;

  setCallout(TEAM[side].name + ' · ' + cfg.label + '出击！', 0);
  await wait(280);
  await moveShip(ship, FIRE_POINT[side].x, FIRE_POINT[side].z, 1100);

  for (let i = 0; i < 3; i += 1) {
    const from = new THREE.Vector3(ship.root.position.x + dir * 1.1, 2.45, ship.root.position.z + 0.25);
    const to = hitPointFor(other);
    spawnProjectile(from, to, other, i);
    await wait(260);
  }
  await wait(1000);
  await moveShip(ship, HOME[side].x, HOME[side].z, 1150);
  setCallout('演示完成 · 可以再试另一队', 1600);
  state.busy = false;
  setAttackDisabled(false);
}

/* ----------------------------- 每帧更新 ----------------------------- */

function updateWater(time) {
  if (!waterMesh) return;
  const geom = waterMesh.geometry;
  const pos = geom.attributes.position;
  const arr = pos.array;
  for (let i = 0; i < pos.count; i += 1) {
    const x = waterBase[i * 3];
    const z = waterBase[i * 3 + 2];
    arr[i * 3 + 1] = Math.sin(x * 0.42 + time * 0.72) * 0.115
      + Math.sin(z * 0.63 - time * 0.52 + x * 0.11) * 0.09
      + Math.sin((x + z) * 0.22 + time * 0.38) * 0.055;
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
}

function updateShips(time) {
  for (const side of ['red', 'blue']) {
    const s = ships[side];
    if (!s) continue;
    s.root.position.y = SHIP_BASE_Y + Math.sin(time * 1.15 + s.phase) * 0.075;
    s.root.rotation.z = Math.sin(time * 0.88 + s.phase) * 0.016;
    s.root.rotation.x = Math.cos(time * 0.73 + s.phase * 1.3) * 0.012;
  }
}

function updateMotions(now) {
  for (let i = motions.length - 1; i >= 0; i -= 1) {
    const m = motions[i];
    const k = clamp((now - m.start) / m.ms, 0, 1);
    const e = easeInOut(k);
    m.ship.root.position.x = lerp(m.fromX, m.toX, e);
    m.ship.root.position.z = lerp(m.fromZ, m.toZ, e);
    if (k >= 1) {
      motions.splice(i, 1);
      m.resolve();
    }
  }
}

function updateFlashes(now) {
  for (let i = flashes.length - 1; i >= 0; i -= 1) {
    const f = flashes[i];
    const k = (now - f.start) / f.life;
    if (k >= 1) {
      if (f.sprite) { world.remove(f.sprite); f.sprite.material.dispose(); }
      if (f.light) world.remove(f.light);
      flashes.splice(i, 1);
      continue;
    }
    if (f.sprite) {
      const grow = 1 + k * 1.25;
      f.sprite.scale.setScalar(f.size * grow);
      f.sprite.material.opacity = Math.pow(1 - k, 1.4);
    }
    if (f.light) f.light.intensity = f.size * Math.pow(1 - k, 2);
  }
}

function updateProjectiles(now) {
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const p = projectiles[i];
    const k = clamp((now - p.start) / p.dur, 0, 1);
    if (k >= 1) {
      p.mesh.traverse((o) => {
        if (o !== p.mesh && o.material) o.material.dispose();
      });
      world.remove(p.mesh);
      projectiles.splice(i, 1);
      impact(p.targetSide, p.to.clone());
      continue;
    }
    p.mesh.position.lerpVectors(p.from, p.to, k);
    p.mesh.position.y += Math.sin(Math.PI * k) * p.arc;
    p.mesh.rotation.z += 0.16;
    p.mesh.rotation.x += 0.07;
  }
}

function updateParticles(now) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    const k = (now - p.start) / p.life;
    if (k >= 1) {
      world.remove(p.mesh);
      p.mesh.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    const dt = 1 / 60;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.vy -= 8.5 * dt;
    p.mesh.scale.setScalar(1 - k * 0.85);
  }
}

function updateForts(now) {
  for (const side of ['red', 'blue']) {
    const f = forts[side];
    if (f.shakeStart >= 0) {
      const k = (now - f.shakeStart) / 460;
      if (k >= 1) {
        f.shakeStart = -1;
        f.root.position.x = f.baseX;
        f.root.position.z = f.baseZ;
      } else {
        const amp = f.shakePower * (1 - k);
        f.root.position.x = f.baseX + Math.sin(k * 95) * amp;
        f.root.position.z = f.baseZ + Math.cos(k * 80) * amp * 0.7;
      }
    }
  }
}

function updateCamera(now) {
  if (cameraTween) {
    const k = clamp((now - cameraTween.start) / cameraTween.dur, 0, 1);
    const e = easeInOut(k);
    camera.position.lerpVectors(cameraTween.fromPos, cameraTween.toPos, e);
    controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, e);
    camera.lookAt(controls.target);
    if (k >= 1) {
      cameraTween = null;
      controls.enabled = true;
      controls.update();
    }
    return;
  }
  controls.update();
}

function updateTags() {
  const placements = [
    ['redFort', forts.red.labelAnchor],
    ['blueFort', forts.blue.labelAnchor],
    ['redShip', new THREE.Vector3(ships.red.root.position.x, SHIP_BASE_Y + ships.red.topY + 0.62, ships.red.root.position.z)],
    ['blueShip', new THREE.Vector3(ships.blue.root.position.x, SHIP_BASE_Y + ships.blue.topY + 0.62, ships.blue.root.position.z)],
  ];
  const w = app.clientWidth;
  const h = app.clientHeight;
  for (const [key, anchor] of placements) {
    const el = getTag(key);
    if (!el) continue;
    const p = anchor.clone().project(camera);
    const on = p.z > -1 && p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.08;
    el.style.opacity = on ? '1' : '0';
    if (on) {
      el.style.transform = `translate(-50%, -50%) translate(${((p.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-p.y * 0.5 + 0.5) * h).toFixed(1)}px)`;
    }
  }
}

function animate(now) {
  if (frozen) return;
  const time = (now - clockStart) / 1000;
  updateWater(time);
  updateShips(time);
  updateMotions(now);
  updateFlashes(now);
  updateProjectiles(now);
  updateParticles(now);
  updateForts(now);
  updateCamera(now);
  updateTags();
  if (renderer && camera) renderer.render(world, camera);
}

/* ----------------------------- 启动入口 ----------------------------- */

async function start() {
  bindUi();
  await loadTemplates();
  buildScene();
  renderer.render(world, camera);

  state.ready = true;
  loading.classList.add('done');
  setTimeout(() => { if (loading && loading.isConnected) loading.remove(); }, 520);
  renderer.setAnimationLoop(animate);
}

// 很小的调试接口，方便验收脚本读取状态，不参与游戏逻辑。
window.__pirateDemo = {
  get ready() { return state.ready; },
  get busy() { return state.busy; },
  get shipTier() { return state.shipTier; },
  get view() { return state.view; },
  get hits() { return state.hits; },
  get error() { return state.error; },
  get frozen() { return frozen; },
  freeze() { frozen = true; },
  attack,
  setView: flyTo,
  setShipTier,
  cameraPosition() { return camera ? camera.position.toArray() : null; },
  setAutoRotate,
};

start().catch((err) => {
  // 记到 console 之外，再显示页面错误；验收脚本若发现 error 会直接报出来。
  showFatal(err);
  console.error(err);
});
