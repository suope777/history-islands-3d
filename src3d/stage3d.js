import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/*
 * 3D 海盗岛舞台（成品用）
 *
 * 只负责表现：加载模型、渲染两座要塞与战船、按引擎的战斗计时播放炮击。
 * 题目、规则、计时和得分全部在 src/game-core.js 与 src3d/app.js 中。
 * 所有模型来自 Kenney Pirate Kit 2.1 (CC0)，由 build-3d.cjs 内嵌。
 */
(function () {
  'use strict';

  const MODELS = window.PIRATE_MODELS || {};
  const TEXTURE_URL = window.PIRATE_TEXTURE || '';
  const SIDES = ['red', 'blue'];
  const TEST_CLOCK = new URLSearchParams(window.location.search).get('testClock') === '1';
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const ISLAND_X = 27.5;
  const ISLAND_Z = -1.2;
  const ISLAND_TOP = 1.95;
  const FORT_SCALE = 0.86;
  const ISLAND_SCALE = 1.25;
  const SHIP_BASE_Y = 0.08;

  /* 性能：上限 1 倍像素比、1024 阴影、低频海面；空闲阶段降帧，开炮时不降帧。 */
  const MAX_DPR = 1;
  const SHADOW_SIZE = 1024;
  const WATER_SEG_X = 48;
  const WATER_SEG_Z = 32;
  const IDLE_FPS = 24;
  const BATTLE_FPS = 60;

  const CAMERA_BASE = {
    pos: new THREE.Vector3(0, 18.8, 39.3),
    target: new THREE.Vector3(0, 8.8, 0),
    fov: 38,
  };

  const TEAM = {
    red: {
      name: '红方',
      ring: 0xff7362,
      stoneTint: 0xff9e8c,
      flag: 0xff6b54,
      gateLight: 0xff7d5a,
      shipTint: 0xffb09c,
    },
    blue: {
      name: '蓝方',
      ring: 0x59b8ff,
      stoneTint: 0x8fc5ff,
      flag: 0x49b6ff,
      gateLight: 0x72c3ff,
      shipTint: 0x9fd0ff,
    },
  };

  const SHIP_TIERS = {
    steady: { label: '铁甲船', model: 'ship-pirate-small', scale: 0.51, hp: 12 },
    assault: { label: '快帆船', model: 'ship-pirate-medium', scale: 0.456, hp: 20 },
    raid: { label: '重炮船', model: 'ship-pirate-large', scale: 0.362, hp: 30 },
  };

  const SHIP_HOME = {
    red: new THREE.Vector3(-19.2, SHIP_BASE_Y, 6.4),
    blue: new THREE.Vector3(19.2, SHIP_BASE_Y, 6.4),
  };
  const DUEL_POINT = {
    red: new THREE.Vector3(-1.7, SHIP_BASE_Y, 2.85),
    blue: new THREE.Vector3(1.7, SHIP_BASE_Y, 2.85),
  };
  const FIRE_POINT = {
    red: new THREE.Vector3(-0.55, SHIP_BASE_Y, 2.75),
    blue: new THREE.Vector3(0.55, SHIP_BASE_Y, 2.75),
  };
  const ADVANCE_POINT = {
    red: new THREE.Vector3(2.8, SHIP_BASE_Y, 3.0),
    blue: new THREE.Vector3(-2.8, SHIP_BASE_Y, 3.0),
  };
  const SHIP_YAW = { red: Math.PI / 2, blue: -Math.PI / 2 };

  const CAST_NAMES = new Set([
    'tower-complete-large', 'tower-complete-small', 'tower-watch',
    'castle-gate', 'castle-wall',
    'flag-high', 'flag-pirate', 'flag-pennant',
    'ship-pirate-small', 'ship-pirate-medium', 'ship-pirate-large',
    'palm-detailed-straight', 'palm-bend', 'rocks-b', 'rocks-c',
    'cannon-mobile', 'cannon',
  ]);

  const G = {
    ready: false,
    mounted: false,
    active: false,
    error: null,
    canvas: null,
    stageEl: null,
    labelsEl: null,
    loadingEl: null,
    errorEl: null,
    tags: { red: null, blue: null },
    tagName: { red: null, blue: null },
    tagHp: { red: null, blue: null },
    snapshot: null,
    round: null,
    battle: null,
    battleKey: '',
    shipsTier: { red: null, blue: null },
    tagVisible: false,
    tagHpNow: { red: 12, blue: 12 },
    lastNow: 0,
    lastPaintPerf: 0,
    lastWaterAt: -1000,
    paintCount: 0,
    renderCount: 0,
    skippedFrames: 0,
    renderMsSum: 0,
    renderMsCount: 0,
    lastRenderMs: 0,
    width: 0,
    height: 0,
    shadowDirty: true,
    camShake: null,
    hitnums: [],
    shipsVisible: { red: false, blue: false },
  };

  const templates = {};
  const tintMaterials = new Map();
  const forts = {};
  const ships = {};

  let renderer = null;
  let camera = null;
  let world = null;
  let waterMesh = null;
  let waterBase = null;
  let glowTexture = null;
  let sparksGeom = null;

  const flashes = [];
  const projectiles = [];
  const particles = [];
  let rafId = 0;

  /* ------------------------------------------------------------------ */
  /* 小工具                                                             */
  /* ------------------------------------------------------------------ */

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

  function readDom() {
    G.canvas = document.getElementById('stageCanvas');
    G.stageEl = document.getElementById('stage3d');
    G.labelsEl = document.getElementById('stageLabels');
    G.loadingEl = document.getElementById('stageLoading');
    G.errorEl = document.getElementById('stageError');
    for (const side of SIDES) {
      G.tags[side] = document.getElementById(side + 'ShipTag');
      G.tagName[side] = document.getElementById(side + 'ShipTagName');
      G.tagHp[side] = document.getElementById(side + 'ShipTagHp');
    }
  }

  function hideTag(side) {
    const el = G.tags[side];
    if (el && !el.hidden) el.hidden = true;
  }

  function clearHitnums() {
    for (const n of G.hitnums) n.el.remove();
    G.hitnums.length = 0;
  }

  /* ------------------------------------------------------------------ */
  /* 模型加载与克隆                                                     */
  /* ------------------------------------------------------------------ */

  async function preload(onProgress) {
    if (Object.keys(templates).length) return Object.keys(templates).length;
    if (!Object.keys(MODELS).length) throw new Error('缺少 3D 模型资源');
    if (!TEXTURE_URL) throw new Error('缺少 3D 贴图资源');
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => (/colormap\.png/i.test(url) ? TEXTURE_URL : url));
    const loader = new GLTFLoader(manager);
    const names = Object.keys(MODELS);
    let loaded = 0;
    const entries = await Promise.all(names.map(async (name) => {
      const gltf = await loader.parseAsync(base64ToArrayBuffer(MODELS[name]), '');
      loaded += 1;
      if (onProgress) onProgress(loaded, names.length);
      return [name, gltf.scene];
    }));
    for (const [name, root] of entries) templates[name] = root;
    return names.length;
  }

  function materialFor(sourceName, material, tint, strength) {
    if (!material) return material;
    if (tint === undefined || tint === null) return material;
    const key = sourceName + '|' + material.uuid + '|' + tint + '|' + strength;
    let mat = tintMaterials.get(key);
    if (!mat) {
      mat = material.clone();
      if (mat.color) mat.color.lerp(new THREE.Color(tint), strength);
      tintMaterials.set(key, mat);
    }
    return mat;
  }

  function cloneModel(name, opts = {}) {
    const src = templates[name];
    if (!src) throw new Error('未知 3D 模型：' + name);
    const out = src.clone(true);
    out.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) {
        o.material = o.material.map((m) => materialFor(name, m, opts.tint, opts.tintStrength ?? 0.5));
      } else {
        o.material = materialFor(name, o.material, opts.tint, opts.tintStrength ?? 0.5);
      }
      o.castShadow = opts.cast === true || CAST_NAMES.has(name);
      o.receiveShadow = true;
      o.frustumCulled = true;
    });
    return out;
  }

  // 让模型的“底边”正好落在 parent 的 local y = bottomY 上。
  function addModel(name, parent, x, bottomY, z, scale = 1, opts = {}) {
    const obj = cloneModel(name, opts);
    obj.scale.setScalar(scale);
    obj.position.set(x, 0, z);
    obj.rotation.y = opts.ry || 0;
    if (opts.rz) obj.rotation.z = opts.rz;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    obj.position.y += bottomY - box.min.y;
    parent.add(obj);
    return obj;
  }

  /* ------------------------------------------------------------------ */
  /* 天空、星星与海面                                                   */
  /* ------------------------------------------------------------------ */

  function buildSky() {
    const uniforms = {
      uTop: { value: new THREE.Color('#06142f') },
      uMid: { value: new THREE.Color('#343776') },
      uHorizon: { value: new THREE.Color('#ff9b66') },
      uSunDir: { value: new THREE.Vector3(-0.34, 0.115, -0.93).normalize() },
      uSunColor: { value: new THREE.Color('#ffd29b') },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor;',
        '#include <common>',
        'void main() {',
        '  float h = vDir.y;',
        '  vec3 c = mix(uHorizon, uMid, smoothstep(-0.015, 0.17, h));',
        '  c = mix(c, uTop, smoothstep(0.12, 0.58, h));',
        '  float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);',
        '  c += uSunColor * (pow(s, 14.0) * 0.20 + pow(s, 80.0) * 0.55 + pow(s, 650.0) * 1.5);',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(130, 32, 18), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    return sky;
  }

  function buildStars(scene) {
    const N = 180;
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
    const geom = new THREE.PlaneGeometry(120, 86, WATER_SEG_X, WATER_SEG_Z);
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

  /* ------------------------------------------------------------------ */
  /* 岛屿与要塞                                                         */
  /* ------------------------------------------------------------------ */

  function cxOf(side) {
    return side === 'red' ? -ISLAND_X : ISLAND_X;
  }

  function buildIsland(side) {
    const team = TEAM[side];
    const cx = cxOf(side);
    const island = new THREE.Group();
    island.position.set(cx, 0, ISLAND_Z);
    island.scale.setScalar(ISLAND_SCALE);
    island.name = side + '-island';

    const cliff = new THREE.Mesh(
      new THREE.CylinderGeometry(7.05, 7.85, 2.25, 16, 2),
      new THREE.MeshStandardMaterial({ color: 0x454258, roughness: 0.94, metalness: 0.02, flatShading: true }),
    );
    cliff.position.y = 0.28;
    cliff.scale.z = 0.78;
    cliff.receiveShadow = true;
    island.add(cliff);

    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(6.55, 7.05, 0.46, 16, 1),
      new THREE.MeshStandardMaterial({ color: 0xd9a463, roughness: 0.95, flatShading: true }),
    );
    sand.position.y = 1.42;
    sand.scale.z = 0.78;
    sand.castShadow = true;
    sand.receiveShadow = true;
    island.add(sand);

    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(5.72, 6.28, 0.36, 16, 1),
      new THREE.MeshStandardMaterial({ color: 0x3c7859, roughness: 0.96, flatShading: true }),
    );
    grass.position.y = 1.78;
    grass.scale.z = 0.78;
    grass.castShadow = true;
    grass.receiveShadow = true;
    island.add(grass);

    const foam = new THREE.Mesh(
      new THREE.RingGeometry(7.25, 7.72, 48),
      new THREE.MeshBasicMaterial({ color: 0xb6e8f4, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }),
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = 0.055;
    foam.scale.y = 0.78;
    island.add(foam);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.93, 0.085, 8, 72),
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
    addModel('castle-gate', root, 0, 0, 0.55, 0.92, stone);
    addModel('castle-wall', root, -2.78, 0, 0.55, 0.92, stone);
    addModel('castle-wall', root, 2.78, 0, 0.55, 0.92, stone);
    addModel('tower-complete-large', root, 0, 0, -2.65, 0.90, stone);
    addModel('tower-complete-small', root, -4.42, 0, 0.36, 0.82, stone);
    addModel('tower-complete-small', root, 4.42, 0, 0.36, 0.82, stone);
    addModel('tower-watch', root, -2.8, 0, -4.25, 0.72, stone);
    addModel('tower-watch', root, 2.8, 0, -4.25, 0.72, stone);
    addModel('flag-pirate', root, 0, 8.78, -2.65, 0.95);
    addModel('flag-high', root, -4.42, 5.55, 0.36, 0.76, { tint: team.flag, tintStrength: 0.92 });
    addModel('flag-high', root, 4.42, 5.55, 0.36, 0.76, { tint: team.flag, tintStrength: 0.92 });
    addModel('flag-pennant', root, 0, 4.68, 0.55, 0.86, { tint: team.flag, tintStrength: 0.92 });
    addModel('cannon-mobile', root, 2.12, 0, 2.04, 0.70, { ry: 0.10 });
    addModel('cannon', root, -2.12, 0, 2.04, 0.70, { ry: -0.06 });
    addModel('barrel', root, -3.10, 0, 1.95, 0.42);
    addModel('crate', root, 3.10, 0, 1.95, 0.40);
    addModel('chest', root, -1.95, 0, 2.52, 0.34, { ry: 0.35 });

    const gateLight = new THREE.PointLight(team.gateLight, 18, 9, 2);
    gateLight.position.set(0, 2.3, 2.3);
    root.add(gateLight);

    const m = side === 'red' ? 1 : -1;
    addModel('palm-detailed-straight', island, -4.25 * m, 1.93, 2.55, 0.94, { ry: 0.23 * m });
    addModel('palm-bend', island, 4.2 * m, 1.93, 2.35, 0.86, { ry: -0.32 * m });
    addModel('palm-detailed-straight', island, 4.85 * m, 1.93, -1.35, 0.72, { ry: 0.5 * m });
    addModel('rocks-b', island, 6.35 * m, 0.42, 2.9, 0.60, { ry: 0.7 * m });
    addModel('rocks-c', island, -6.1 * m, 0.36, 2.5, 0.55, { ry: 0.2 * m });
    addModel('structure-platform-dock', island, 5.3 * m, 0.52, 4.15, 1.1, { ry: 0.08 * m });
    addModel('boat-row-small', island, 7.05 * m, 0.08, 4.4, 0.42, { ry: 0.9 * m + 1.2 });
    addModel('barrel', island, 3.6 * m, 1.93, 3.0, 0.42);
    addModel('crate', island, 2.75 * m, 1.93, 3.1, 0.40, { ry: 0.25 * m });

    forts[side] = {
      root,
      baseX: root.position.x,
      baseY: root.position.y,
      baseZ: root.position.z,
      shakeStart: -1,
      shakePower: 0,
      hitPoint: new THREE.Vector3(
        cxOf(side) + (side === 'red' ? 1.65 : -1.65) * ISLAND_SCALE,
        4.85 * ISLAND_SCALE,
        ISLAND_Z + 0.2 * ISLAND_SCALE
      ),
    };
  }

  /* ------------------------------------------------------------------ */
  /* 战船                                                               */
  /* ------------------------------------------------------------------ */

  function createShip(side) {
    const root = new THREE.Group();
    root.name = side + '-ship';
    root.position.copy(SHIP_HOME[side]);
    root.rotation.y = SHIP_YAW[side];
    const holder = new THREE.Group();
    root.add(holder);
    world.add(root);
    ships[side] = {
      root,
      holder,
      tier: null,
      topY: 4.2,
      phase: side === 'red' ? 0.6 : 2.2,
    };
    setShipModel(side, 'steady');
    root.visible = false;
    G.shipsVisible[side] = false;
  }

  function setShipModel(side, key) {
    const cfg = SHIP_TIERS[key];
    if (!cfg) return;
    const ship = ships[side];
    while (ship.holder.children.length) ship.holder.remove(ship.holder.children[0]);
    const model = cloneModel(cfg.model, { tint: TEAM[side].shipTint, tintStrength: 0.46 });
    model.scale.setScalar(cfg.scale);
    model.position.y = cfg.scale;
    ship.holder.add(model);
    ship.tier = key;
    ship.topY = 9.95 * cfg.scale;
    G.shipsTier[side] = key;
    G.shadowDirty = true;
  }

  function ensureShipTier(side, key) {
    if (!SHIP_TIERS[key]) return;
    if (ships[side].tier !== key) setShipModel(side, key);
  }

  function buildScene() {
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x6b577a, 48, 150);
    world = scene;

    scene.add(buildSky());
    buildStars(scene);
    buildOcean(scene);

    scene.add(new THREE.HemisphereLight(0xa9c7ff, 0x3d2d3b, 1.35));
    const sun = new THREE.DirectionalLight(0xffca9f, 2.45);
    sun.position.set(-20, 26, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    sun.shadow.camera.left = -42;
    sun.shadow.camera.right = 42;
    sun.shadow.camera.top = 32;
    sun.shadow.camera.bottom = -22;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x7da9ff, 0.75);
    fill.position.set(18, 10, -14);
    scene.add(fill);

    for (const side of SIDES) {
      const island = buildIsland(side);
      scene.add(island);
      buildFort(side, island);
    }

    camera = new THREE.PerspectiveCamera(CAMERA_BASE.fov, 16 / 9, 0.2, 240);
    camera.position.copy(CAMERA_BASE.pos);
    camera.lookAt(CAMERA_BASE.target);
    camera.updateMatrixWorld();

    renderer = new THREE.WebGLRenderer({
      canvas: G.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    renderer.setClearColor(0x06142f, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    createShip('red');
    createShip('blue');
    initGlow();
  }

  function initGlow() {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.18, 'rgba(255,244,205,.95)');
    grad.addColorStop(0.5, 'rgba(255,183,90,.42)');
    grad.addColorStop(1, 'rgba(255,140,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    glowTexture = new THREE.CanvasTexture(c);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
  }

  /* ------------------------------------------------------------------ */
  /* 3D 时间轴：与旧 2D 版使用同一套战斗时间点                           */
  /* ------------------------------------------------------------------ */

  function battleTimings(battle) {
    const tickTimes = [];
    const hasTicks = battle.mode === 'duel' && Array.isArray(battle.ticks);
    if (hasTicks) {
      for (let i = 0; i < battle.ticks.length; i += 1) tickTimes.push(650 + i * 150);
    }
    if (battle.mode === 'solo') {
      return { tickTimes: [], lastTick: 600, moveStart: 120, moveEnd: 1100, impactAt: 1100, leaveAt: 1400 };
    }
    const lastTick = tickTimes.length ? tickTimes[tickTimes.length - 1] : 600;
    if (battle.survivor) {
      const moveStart = lastTick + 110;
      const impactAt = moveStart + 460;
      return { tickTimes, lastTick, moveStart, moveEnd: impactAt, impactAt, leaveAt: impactAt + 230 };
    }
    return { tickTimes, lastTick, moveStart: null, moveEnd: null, impactAt: null, leaveAt: null };
  }

  function shipPath(side, t, ctx) {
    const home = SHIP_HOME[side];
    if (ctx.mode === 'solo') {
      if (side !== ctx.survivor) return { x: home.x, z: home.z };
      const p = easeInOut(clamp((t - 120) / (1100 - 120), 0, 1));
      const point = FIRE_POINT[side];
      return { x: lerp(home.x, point.x, p), z: lerp(home.z, point.z, p) };
    }
    const travel = easeInOut(clamp((t - 120) / (600 - 120), 0, 1));
    let x = lerp(home.x, DUEL_POINT[side].x, travel);
    let z = lerp(home.z, DUEL_POINT[side].z, travel);
    if (ctx.survivor === side && ctx.timing.moveStart !== null) {
      const k = easeInOut(clamp((t - ctx.timing.moveStart) / (ctx.timing.impactAt - ctx.timing.moveStart), 0, 1));
      const to = ADVANCE_POINT[side];
      x = lerp(x, to.x, k);
      z = lerp(z, to.z, k);
    }
    return { x, z };
  }

  function clearEffects() {
    for (const f of flashes) {
      if (f.sprite) { world.remove(f.sprite); f.sprite.material.dispose(); }
      if (f.light) { if (f.light.parent) f.light.parent.remove(f.light); }
    }
    flashes.length = 0;
    for (const p of projectiles) {
      p.mesh.traverse((o) => { if (o !== p.mesh && o.isSprite && o.material) o.material.dispose(); });
      if (p.mesh.parent) world.remove(p.mesh);
    }
    projectiles.length = 0;
    for (const p of particles) {
      if (p.mesh.parent) world.remove(p.mesh);
      p.mesh.material.dispose();
    }
    particles.length = 0;
    clearHitnums();
    for (const side of SIDES) {
      const f = forts[side];
      if (f) {
        f.shakeStart = -1;
        f.root.position.x = f.baseX;
        f.root.position.z = f.baseZ;
      }
    }
    G.camShake = null;
  }

  function spawnFlash(pos, size, color, life, now) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 1,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.setScalar(size);
    sprite.renderOrder = 5;
    world.add(sprite);
    flashes.push({ sprite, start: now, life, size });
  }

  function spawnSparks(point, count, now) {
    if (!sparksGeom) sparksGeom = new THREE.SphereGeometry(0.065, 4, 3);
    const n = REDUCED ? Math.min(3, count) : count;
    for (let i = 0; i < n; i += 1) {
      const m = new THREE.Mesh(sparksGeom, new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xfff4cc : 0xffae4c }));
      m.position.copy(point);
      world.add(m);
      particles.push({
        mesh: m,
        vx: rand(-3.4, 3.4),
        vy: rand(1.4, 4.5),
        vz: rand(-2.2, 2.2),
        start: now,
        life: 360 + rand(0, 180),
        lastNow: now,
      });
    }
  }

  function hitPointFor(side) {
    const base = forts[side].hitPoint;
    return new THREE.Vector3(base.x + rand(-0.28, 0.28), base.y + rand(-0.25, 0.3), base.z + rand(-0.65, 0.65));
  }

  function addHitnum(worldPoint, text, now, colorClass) {
    if (!G.labelsEl) return;
    const el = document.createElement('span');
    el.className = 'hitnum' + (colorClass ? ' ' + colorClass : '');
    el.textContent = text;
    el.style.opacity = '0';
    G.labelsEl.appendChild(el);
    G.hitnums.push({ el, point: worldPoint.clone(), start: now, life: 760 });
  }

  function shotFrom(ship, side) {
    return new THREE.Vector3(
      ship.root.position.x + (side === 'red' ? 1.0 : -1.0),
      ship.root.position.y + 2.3,
      ship.root.position.z + 0.28,
    );
  }

  function spawnBullet(from, to, now, endAt, arc, attacker) {
    const ball = cloneModel('cannon-ball', { cast: true });
    ball.scale.setScalar(0.21);
    ball.position.copy(from);
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: attacker === 'red' ? 0xffb25e : 0x93d6ff,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    aura.scale.setScalar(4.3);
    aura.renderOrder = 4;
    ball.add(aura);
    world.add(ball);
    projectiles.push({ mesh: ball, from: from.clone(), to: to.clone(), start: now, end: endAt, arc });
    spawnFlash(from, 1.4, 0xffc57b, 180, now);
  }

  /* ------------------------------------------------------------------ */
  /* 战斗的视觉事件                                                     */
  /* ------------------------------------------------------------------ */

  function beginBattle(s) {
    clearEffects();
    const bt = s.battle;
    const timing = battleTimings(bt);
    const startHp = {
      red: bt.units.red && bt.units.red.tier && bt.units.red.hp > 0 ? bt.units.red.hp : 0,
      blue: bt.units.blue && bt.units.blue.tier && bt.units.blue.hp > 0 ? bt.units.blue.hp : 0,
    };
    const ctx = {
      key: s.roundNo + ':' + bt.startedAt,
      startedAt: bt.startedAt,
      mode: bt.mode,
      survivor: bt.survivor,
      timing,
      startHp,
      tickTimes: timing.tickTimes,
      participants: { red: startHp.red > 0, blue: startHp.blue > 0 },
      sinkStart: { red: null, blue: null },
      volleys: [],
    };

    for (const side of SIDES) {
      const participant = ctx.participants[side];
      ctx.sinkStart[side] = null;
      ships[side].root.visible = participant;
      G.shipsVisible[side] = participant;
      if (participant) ensureShipTier(side, bt.units[side].tier);
    }

    let prev = { red: startHp.red, blue: startHp.blue };
    if (ctx.mode === 'duel') {
      for (let i = 0; i < timing.tickTimes.length; i += 1) {
        const after = bt.ticks[i];
        for (const target of SIDES) {
          const loss = prev[target] - after[target + 'Hp'];
          if (loss > 0) {
            ctx.volleys.push({
              kind: 'tick', attacker: target === 'red' ? 'blue' : 'red', target,
              impactAt: timing.tickTimes[i], spawnAt: timing.tickTimes[i] - 260,
              damage: loss, spawned: false, resolved: false,
            });
          }
        }
        prev = { red: after.redHp, blue: after.blueHp };
      }
    }

    if (ctx.survivor && timing.impactAt !== null) {
      const target = bt.damage.blue > 0 ? 'blue' : bt.damage.red > 0 ? 'red' : null;
      if (target) {
        const total = bt.damage[target];
        for (let j = 0; j < 3; j += 1) {
          const impactAt = timing.impactAt + j * 140;
          ctx.volleys.push({
            kind: 'castle', attacker: ctx.survivor, target,
            impactAt, spawnAt: impactAt - 320, damage: j === 0 ? total : 0,
            index: j, spawned: false, resolved: false,
          });
        }
      }
    }
    ctx.volleys.sort((a, b) => a.impactAt - b.impactAt);

    G.battle = ctx;
    G.battleKey = ctx.key;
    G.shadowDirty = true;
  }

  function resolveVolley(ctx, v, s, now) {
    v.resolved = true;
    if (v.kind === 'tick') {
      const targetShip = ships[v.target];
      const p = new THREE.Vector3(
        targetShip.root.position.x + rand(-0.35, 0.35),
        2.25 + rand(-0.25, 0.3),
        targetShip.root.position.z + rand(-0.35, 0.35),
      );
      spawnFlash(p, 3.0, 0xffc579, 230, now);
      spawnFlash(p, 1.3, 0xfff5dc, 130, now);
      spawnSparks(p, 4, now);
      if (v.damage > 0) addHitnum(p, '-' + v.damage, now);
      return;
    }

    if (v.kind === 'castle') {
      const point = hitPointFor(v.target);
      spawnFlash(point, 5.2, 0xffc579, 260, now);
      spawnFlash(point, 2.0, 0xfff5dc, 140, now);
      const light = new THREE.PointLight(0xffb55c, 38, 16, 2);
      light.position.copy(point);
      world.add(light);
      flashes.push({ light, start: now, life: 210, size: 38 });
      spawnSparks(point, 7, now);
      const f = forts[v.target];
      f.shakeStart = now;
      f.shakePower = 0.21;
      if (!REDUCED) G.camShake = { start: now, life: 360, power: 0.14 };
      if (v.damage > 0) addHitnum(point, '-' + v.damage, now);
    }
  }

  function updateBattleShips(ctx, s, now) {
    const t = Math.max(0, now - ctx.startedAt);
    for (const side of SIDES) {
      const ship = ships[side];
      if (!ctx.participants[side]) { ship.root.visible = false; continue; }
      const pos = shipPath(side, t, ctx);
      const bob = REDUCED ? 0 : Math.sin(t * 0.0013 + ship.phase) * 0.06;
      let tilt = REDUCED ? 0 : Math.sin(t * 0.0011 + ship.phase) * 0.016;
      ship.root.position.x = pos.x;
      ship.root.position.z = pos.z;
      ship.root.position.y = SHIP_BASE_Y + bob;
      ship.root.rotation.x = 0.012 * Math.cos(t * 0.0009 + ship.phase);
      ship.root.rotation.z = tilt;

      const sinkAt = ctx.sinkStart[side];
      if (sinkAt !== null) {
        const k = clamp((now - sinkAt) / 650, 0, 1);
        ship.root.position.y = SHIP_BASE_Y + bob - k * 2.6;
        ship.root.rotation.z = (side === 'red' ? -1 : 1) * k * 0.95;
        if (k >= 1) ship.root.visible = false;
      }
      ship.root.rotation.y = SHIP_YAW[side];
    }
    return t;
  }

  function updateBattle(s, now) {
    const bt = s.battle;
    if (!bt) return;
    const key = s.roundNo + ':' + bt.startedAt;
    if (!G.battle || G.battleKey !== key) beginBattle(s);
    const ctx = G.battle;
    const t = updateBattleShips(ctx, s, now);

    // 血量、沉没：与 2D 版的 tick 时间严格一致
    let passed = 0;
    for (let i = 0; i < ctx.tickTimes.length; i += 1) {
      if (t >= ctx.tickTimes[i]) passed = i + 1;
    }
    for (const side of SIDES) {
      if (!ctx.participants[side]) { G.tagHpNow[side] = 0; continue; }
      let hp = ctx.startHp[side];
      if (passed > 0 && bt.ticks[passed - 1]) hp = bt.ticks[passed - 1][side + 'Hp'];
      G.tagHpNow[side] = hp;
      if (hp <= 0 && ctx.sinkStart[side] === null) {
        let tickAt = now;
        for (let i = 0; i < ctx.tickTimes.length; i += 1) {
          if (t >= ctx.tickTimes[i]) {
            const after = bt.ticks[i][side + 'Hp'];
            if (after <= 0) { tickAt = ctx.startedAt + ctx.tickTimes[i]; break; }
          }
        }
        ctx.sinkStart[side] = tickAt;
        const p = new THREE.Vector3(ships[side].root.position.x, 0.22, ships[side].root.position.z);
        spawnFlash(p, 2.2, 0x9cd8ef, 300, now);
        spawnSparks(p, 5, now);
      }
    }

    // 出膛、飞行、命中。所有时间都是引擎时间，测试时钟下也能精确复现。
    for (const v of ctx.volleys) {
      const impactAt = ctx.startedAt + v.impactAt;
      if (!v.spawned && now >= ctx.startedAt + v.spawnAt && now < impactAt) {
        v.spawned = true;
        const from = shotFrom(ships[v.attacker], v.attacker);
        let to;
        if (v.kind === 'tick') {
          const ts = ships[v.target];
          to = new THREE.Vector3(ts.root.position.x, ts.root.position.y + 2.15, ts.root.position.z);
        } else {
          to = hitPointFor(v.target);
        }
        spawnBullet(from, to, now, impactAt, v.kind === 'castle' ? 2.0 + (v.index || 0) * 0.3 : 1.3, v.attacker);
      }
      if (!v.resolved && now >= impactAt) {
        if (!v.spawned) v.spawned = true;
        resolveVolley(ctx, v, s, now);
      }
    }
    updateProjectiles(now);
  }

  /* ------------------------------------------------------------------ */
  /* 每帧表现更新                                                       */
  /* ------------------------------------------------------------------ */

  function updateWater(now) {
    if (!waterMesh || REDUCED) return;
    if (now - G.lastWaterAt < 33) return;
    G.lastWaterAt = now;
    const time = now / 1000;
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

  function updateIdleShips(t) {
    for (const side of SIDES) {
      const ship = ships[side];
      ship.root.position.x = SHIP_HOME[side].x;
      ship.root.position.z = SHIP_HOME[side].z;
      const bob = REDUCED ? 0 : Math.sin(t * 0.00115 + ship.phase) * 0.075;
      ship.root.position.y = SHIP_BASE_Y + bob;
      ship.root.rotation.x = REDUCED ? 0 : Math.cos(t * 0.00073 + ship.phase * 1.3) * 0.012;
      ship.root.rotation.z = REDUCED ? 0 : Math.sin(t * 0.00088 + ship.phase) * 0.016;
      ship.root.rotation.y = SHIP_YAW[side];
    }
  }

  function updateFlashes(now) {
    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const f = flashes[i];
      const k = (now - f.start) / f.life;
      if (k >= 1) {
        if (f.sprite) { world.remove(f.sprite); f.sprite.material.dispose(); }
        if (f.light && f.light.parent) f.light.parent.remove(f.light);
        flashes.splice(i, 1);
        continue;
      }
      if (f.sprite) {
        f.sprite.scale.setScalar(f.size * (1 + k * 1.25));
        f.sprite.material.opacity = Math.pow(1 - k, 1.4);
      }
      if (f.light) f.light.intensity = f.size * Math.pow(1 - k, 2);
    }
  }

  function updateProjectiles(now) {
    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const p = projectiles[i];
      const k = clamp((now - p.start) / Math.max(1, p.end - p.start), 0, 1);
      if (k >= 1) {
        p.mesh.traverse((o) => { if (o !== p.mesh && o.isSprite && o.material) o.material.dispose(); });
        world.remove(p.mesh);
        projectiles.splice(i, 1);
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
      const dt = Math.max(0, Math.min(0.05, (now - (p.lastNow || now)) / 1000));
      p.lastNow = now;
      if (dt > 0) {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.vy -= 8.5 * dt;
      }
      p.mesh.scale.setScalar(1 - k * 0.85);
    }
  }

  function updateForts(now) {
    for (const side of SIDES) {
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
    let sx = 0;
    let sy = 0;
    if (G.camShake && !REDUCED) {
      const k = (now - G.camShake.start) / G.camShake.life;
      if (k >= 1) {
        G.camShake = null;
      } else {
        const amp = G.camShake.power * (1 - k);
        sx = Math.sin(k * 70) * amp;
        sy = Math.cos(k * 58) * amp * 0.7;
      }
    }
    camera.position.set(CAMERA_BASE.pos.x + sx, CAMERA_BASE.pos.y + sy, CAMERA_BASE.pos.z);
    camera.lookAt(CAMERA_BASE.target.x, CAMERA_BASE.target.y + sy * 0.4, CAMERA_BASE.target.z);
  }

  function applyCameraForAspect() {
    if (!camera) return;
    camera.fov = CAMERA_BASE.fov;
    camera.updateProjectionMatrix();
    camera.position.copy(CAMERA_BASE.pos);
    camera.lookAt(CAMERA_BASE.target);
  }

  function projectToScreen(v) {
    if (!camera || !G.stageEl) return null;
    const p = v.clone().project(camera);
    if (p.z < -1 || p.z > 1) return null;
    return {
      x: (p.x * 0.5 + 0.5) * G.width,
      y: (-p.y * 0.5 + 0.5) * G.height,
    };
  }

  function updateHitnums(now) {
    for (let i = G.hitnums.length - 1; i >= 0; i -= 1) {
      const n = G.hitnums[i];
      const k = (now - n.start) / n.life;
      if (k >= 1) {
        n.el.remove();
        G.hitnums.splice(i, 1);
        continue;
      }
      const screen = projectToScreen(n.point);
      if (!screen) { n.el.style.opacity = '0'; continue; }
      n.el.style.opacity = String(clamp(1 - k, 0, 1));
      n.el.style.transform = 'translate(-50%, -50%) translate(' + screen.x.toFixed(1) + 'px,' + (screen.y - 24 - k * 44).toFixed(1) + 'px)';
    }
  }

  function updateTags(s, now) {
    const visible = !!(s.round && (s.phase === 'answer' || s.phase === 'reveal' || s.phase === 'battle'));
    G.tagVisible = visible;
    for (const side of SIDES) {
      const el = G.tags[side];
      if (!el) continue;
      const show = visible && ships[side].root.visible;
      el.hidden = !show;
      if (!show) continue;
      const tierKey = s.phase === 'battle' && s.battle && s.battle.units[side] && s.battle.units[side].tier
        ? s.battle.units[side].tier
        : G.shipsTier[side] || 'steady';
      const cfg = SHIP_TIERS[tierKey];
      if (G.tagName[side].textContent !== cfg.label) G.tagName[side].textContent = cfg.label;
      const hp = s.phase === 'battle' ? G.tagHpNow[side] : cfg.hp;
      const hpText = Math.max(0, hp) + '/' + cfg.hp;
      if (G.tagHp[side].textContent !== hpText) G.tagHp[side].textContent = hpText;
      const ship = ships[side];
      const anchor = new THREE.Vector3(ship.root.position.x, ship.root.position.y + ship.topY + 0.62, ship.root.position.z);
      const p = anchor.clone().project(camera);
      const on = p.z > -1 && p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.15;
      if (on) {
        el.style.transform = 'translate(-50%, -100%) translate(' + ((p.x * 0.5 + 0.5) * G.width).toFixed(1) + 'px,' + ((-p.y * 0.5 + 0.5) * G.height).toFixed(1) + 'px)';
      }
      el.style.opacity = on ? '1' : '0';
    }
  }

  /* ------------------------------------------------------------------ */
  /* 按引擎快照切换表现                                                 */
  /* ------------------------------------------------------------------ */

  function enterRound(s) {
    clearEffects();
    G.battle = null;
    G.battleKey = '';
    for (const side of SIDES) {
      const ship = ships[side];
      ship.root.visible = false;
      ship.root.rotation.x = 0;
      ship.root.rotation.z = 0;
      ship.root.rotation.y = SHIP_YAW[side];
      ensureShipTier(side, 'steady');
      G.shipsVisible[side] = false;
      G.tagHpNow[side] = SHIP_TIERS.steady.hp;
    }
    G.shadowDirty = true;
  }

  function syncState(s, now) {
    if (!s) return;
    G.snapshot = s;

    if (s.round !== G.round) {
      G.round = s.round || null;
      enterRound(s);
    }

    if (s.round && s.phase !== 'tierSelect' && s.phase !== 'countdown') {
      for (const side of SIDES) {
        const ss = s.sides[side];
        if (ss && ss.tierChosen && ss.tier) ensureShipTier(side, ss.tier);
      }
    }

    if (s.phase === 'battle' && s.battle) {
      updateBattle(s, now);
    } else {
      if (G.battle) {
        clearEffects();
        G.battle = null;
        G.battleKey = '';
      }
      const revealCorrect = s.phase === 'reveal' && !!s.round;
      for (const side of SIDES) {
        const visible = revealCorrect && !!s.sides[side].correct;
        ships[side].root.visible = visible;
        G.shipsVisible[side] = visible;
        if (s.round) G.tagHpNow[side] = SHIP_TIERS[G.shipsTier[side] || 'steady'].hp;
      }
      updateIdleShips(now);
    }

    updateWater(now);
    updateFlashes(now);
    updateProjectiles(now);
    updateParticles(now);
    updateForts(now);
    updateCamera(now);
  }

  /* ------------------------------------------------------------------ */
  /* 渲染调度                                                           */
  /* ------------------------------------------------------------------ */

  function fpsForPhase(phase) {
    if (phase === 'battle') return BATTLE_FPS;
    return IDLE_FPS;
  }

  function paint(now) {
    if (!G.mounted || !G.snapshot) return;
    const s = G.snapshot;
    syncState(s, now);
    const t0 = performance.now();
    const shadowEvery = s.phase === 'battle' ? 2 : 4;
    if (G.shadowDirty || G.paintCount % shadowEvery === 0) {
      renderer.shadowMap.needsUpdate = true;
      G.shadowDirty = false;
    }
    renderer.render(world, camera);
    const ms = performance.now() - t0;
    G.paintCount += 1;
    G.renderCount += 1;
    G.lastRenderMs = Math.round(ms * 10) / 10;
    G.renderMsSum += ms;
    G.renderMsCount += 1;
    G.lastPaintPerf = performance.now();
    G.lastNow = now;
    updateTags(s, now);
    updateHitnums(now);
  }

  function loop() {
    rafId = requestAnimationFrame(loop);
    if (TEST_CLOCK || !G.active || !G.mounted || !G.snapshot) return;
    const s = G.snapshot;
    const targetGap = 1000 / fpsForPhase(s.phase) - 1.5;
    if (performance.now() - G.lastPaintPerf < targetGap) { G.skippedFrames += 1; return; }
    paint(s.now);
  }

  function resize() {
    if (!G.mounted || !renderer || !camera || !G.stageEl) return;
    const w = G.stageEl.clientWidth;
    const h = G.stageEl.clientHeight;
    if (w < 2 || h < 2) return;
    G.width = w;
    G.height = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    applyCameraForAspect();
    G.shadowDirty = true;
  }

  function mount() {
    if (G.mounted) return true;
    readDom();
    buildScene();
    G.mounted = true;
    G.ready = true;
    resize();
    if (!TEST_CLOCK) rafId = requestAnimationFrame(loop);
    return true;
  }

  function setActive(active) {
    G.active = Boolean(active);
    if (G.active) {
      resize();
      if (TEST_CLOCK && G.snapshot) paint(G.snapshot.now);
    }
  }

  function reset() {
    G.snapshot = null;
    G.round = null;
    G.battle = null;
    G.battleKey = '';
    if (G.mounted) {
      clearEffects();
      G.tagVisible = false;
      for (const side of SIDES) {
        hideTag(side);
        ships[side].root.visible = false;
        ships[side].root.rotation.x = 0;
        ships[side].root.rotation.z = 0;
        ships[side].root.rotation.y = SHIP_YAW[side];
        ships[side].root.position.copy(SHIP_HOME[side]);
        G.shipsVisible[side] = false;
      }
    }
  }

  function sync(s) {
    if (!s || s.phase === 'setup') return;
    G.snapshot = s;
    if (!G.mounted) return;
    if (TEST_CLOCK) paint(s.now);
  }

  function metrics() {
    const s = G.snapshot;
    return {
      ready: G.ready,
      mounted: G.mounted,
      active: G.active,
      error: G.error,
      phase: s ? s.phase : null,
      roundNo: s ? s.roundNo : 0,
      renders: G.renderCount,
      paints: G.paintCount,
      skippedFrames: G.skippedFrames,
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      dpr: renderer ? renderer.getPixelRatio() : 0,
      width: G.width,
      height: G.height,
      lastRenderMs: G.lastRenderMs,
      avgRenderMs: G.renderMsCount ? Math.round((G.renderMsSum / G.renderMsCount) * 10) / 10 : 0,
      projectiles: projectiles.length,
      flashes: flashes.length,
      particles: particles.length,
      hitnums: G.hitnums.length,
      shipsVisible: { red: ships.red ? ships.red.root.visible : false, blue: ships.blue ? ships.blue.root.visible : false },
      shipsTier: { red: G.shipsTier.red, blue: G.shipsTier.blue },
      tagVisible: G.tagVisible,
      tagHp: { red: G.tagHpNow.red, blue: G.tagHpNow.blue },
      lastNow: G.lastNow,
    };
  }

  window.PirateStage = {
    preload,
    mount,
    setActive,
    resize,
    sync,
    reset,
    metrics,
    _state: G,
  };
})();
