// The clinic and its city as one white architectural model, built entirely in code.
// Each floor is a doctor and each window is a half-hour slot. A lit window is taken.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import gsap from "gsap";

const INK = 0x15315f, IVORY = 0xf1eee3, WALL = 0xfbf9f2, TILE = 0x1f9fb0, LIGHT = 0xd9f24b, ROOF = 0x24406f;
const FLOOR_H = 3.7, BASE = 0.6;
const COLUMNS = [-11.6, -8.6, -5.6, 5.6, 8.6, 11.6];

/** Camera stops along the scroll: where it stands, what it looks at. */
const PATH: [number, [number, number, number], [number, number, number]][] = [
  [0, [330, 300, 590], [0, 8, 0]],
  [0.14, [86, 70, 150], [2, 2, 0]],
  [0.36, [52, 34, 84], [0, 4, 0]],
  [0.54, [10, 13, 78], [0, 8.6, 0]],
  [0.68, [-4, 10, 74], [0, 8.6, 0]],
  [0.82, [-17, 8.5, 36], [-4.5, 7.4, 4]],
  [1, [30, 46, 40], [0, 3, -7]],
];

export type ClinicScene = {
  progress(p: number): void;
  show(taken: Set<string>, date: string, times: Record<number, string[]>, animate: boolean): void;
  place(point: "floor1" | "floor2" | "floor3" | "door" | "court"): { x: number; y: number; visible: boolean };
  pointer(x: number, y: number): void;
  /** Where on screen the clinic sits at the very start: inside the headline's window. */
  focus(x: number, y: number): void;
  resize(): void;
  dispose(): void;
};

const ANCHORS = { floor1: [13.6, BASE + FLOOR_H * 3 - 0.1, 4.2], floor2: [13.6, BASE + FLOOR_H * 2 - 0.1, 4.2], floor3: [13.6, BASE + FLOOR_H - 0.1, 4.2], door: [0, 3.2, 6.2], court: [0, 4.2, -11] } as const;

/** Deterministic randomness, so the city is the same on every visit. */
function seeded(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

/** A pointed arch standing on y = 0. */
function arch(w: number, h: number, shape: THREE.Shape | THREE.Path = new THREE.Shape()) {
  const r = w / 2, spring = h - w * 0.62;
  shape.moveTo(-r, 0); shape.lineTo(-r, spring);
  shape.quadraticCurveTo(-r, h - w * 0.2, 0, h);
  shape.quadraticCurveTo(r, h - w * 0.2, r, spring);
  shape.lineTo(r, 0); shape.lineTo(-r, 0);
  return shape;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

export function createScene(canvas: HTMLCanvasElement): ClinicScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(IVORY);
  scene.fog = new THREE.Fog(IVORY, 70, 330);
  const camera = new THREE.PerspectiveCamera(30, 1, 2, 1400);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd6d2c4, 2.35));
  const sun = new THREE.DirectionalLight(0xfff6e2, 1.75);
  sun.position.set(-46, 62, 58);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -74, right: 74, top: 74, bottom: -74, near: 1, far: 220 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 5;
  scene.add(sun);

  const mat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const white = mat(WALL), soft = mat(0xf4f1e7), tile = mat(TILE), roof = mat(ROOF), dark = mat(INK), leaf = mat(0x7fb0a6), water = mat(0x8fd3dc);
  const line = new THREE.LineBasicMaterial({ color: 0x9a9a92, transparent: true, opacity: 0.5 });

  const add = (g: THREE.BufferGeometry, m: THREE.Material, lines = false, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    if (lines) parent.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 24), line));
    return mesh;
  };
  const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((p) => { const g = p.index ? p.toNonIndexed() : p; g.deleteAttribute("uv"); return g; }));

  // ---------- Ground ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), mat(0xf3f0e5));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- City: a planned grid of flat-roofed houses ----------
  const random = seeded(786), houses: THREE.BufferGeometry[] = [], crowns: THREE.BufferGeometry[] = [], trunks: THREE.BufferGeometry[] = [];
  for (let gx = -13; gx <= 13; gx++) for (let gz = -13; gz <= 11; gz++) {
    const cx = gx * 17 + (gx % 3 === 0 ? 2 : 0), cz = gz * 17;
    if (Math.abs(cx) < 30 && cz > -38 && cz < 34) continue; // the clinic's own square
    if (Math.abs(cx) < 9) continue; // the avenue
    if ((gx + 26) % 5 === 0 && random() > 0.25) { // a park strip
      for (let i = 0; i < 3; i++) { const x = cx + random() * 12 - 6, z = cz + random() * 12 - 6, s = 1.1 + random() * 1.1; crowns.push(new THREE.IcosahedronGeometry(s, 1).translate(x, 1.6 + s, z)); trunks.push(box(0.3, 2, 0.3, x, 0, z)); }
      continue;
    }
    for (let i = 0; i < 4; i++) {
      if (random() < 0.16) continue;
      const w = 4.6 + random() * 2.4, d = 4.6 + random() * 2.4, h = 2.6 + random() ** 2 * 9;
      const x = cx + (i % 2 ? 3.7 : -3.7), z = cz + (i > 1 ? 3.7 : -3.7);
      houses.push(box(w, h, d, x, 0, z), box(w + 0.3, 0.35, d + 0.3, x, h - 0.1, z));
      if (random() > 0.45) houses.push(box(w * 0.4, 1.3, d * 0.4, x - w * 0.2, h, z - d * 0.2)); // stair head
      if (random() > 0.6) houses.push(new THREE.CylinderGeometry(0.5, 0.5, 1, 10).translate(x + w * 0.25, h + 0.75, z + d * 0.2)); // water tank
    }
  }
  add(join(houses), white, true);
  add(join(crowns), soft);
  add(join(trunks), soft);

  // Hills behind the city
  const hills = new THREE.PlaneGeometry(760, 120, 60, 8).rotateX(-Math.PI / 2).translate(0, 0, -285);
  const hp = hills.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), t = (hp.getZ(i) + 345) / 120;
    hp.setY(i, Math.sin(t * Math.PI) * (30 + 16 * Math.sin(x * 0.021) + 11 * Math.sin(x * 0.063 + 2) + 5 * Math.sin(x * 0.17)));
  }
  const hillFlat = hills.toNonIndexed(); hillFlat.computeVertexNormals();
  add(hillFlat, soft);

  // ---------- The clinic ----------
  const clinic = new THREE.Group();
  scene.add(clinic);
  const H = BASE + FLOOR_H * 3;
  const solid: THREE.BufferGeometry[] = [box(31, BASE, 11, 0, 0, 0)];

  // Front wall with real window openings
  for (const side of [-1, 1]) {
    const wall = new THREE.Shape();
    const inner = 3.9, outer = 13.6;
    wall.moveTo(side * inner, 0); wall.lineTo(side * outer, 0); wall.lineTo(side * outer, FLOOR_H * 3); wall.lineTo(side * inner, FLOOR_H * 3); wall.closePath();
    for (const x of COLUMNS.filter((c) => Math.sign(c) === side)) for (let f = 0; f < 3; f++) {
      const hole = arch(1.7, 2.5, new THREE.Path());
      wall.holes.push(new THREE.Path(hole.getPoints(10).map((p) => new THREE.Vector2(p.x + x, p.y + f * FLOOR_H + 0.62))));
    }
    solid.push(new THREE.ExtrudeGeometry(wall, { depth: 0.9, bevelEnabled: false, curveSegments: 10 }).translate(0, BASE, 3.1));
    solid.push(box(0.6, H - BASE, 8, side * 13.3, BASE, -0.6), box(9.7, H - BASE, 0.5, side * 8.75, BASE, -4.4));
    solid.push(box(10.4, 0.5, 9.2, side * 8.75, H, -0.3), box(10.4, 0.9, 0.35, side * 8.75, H + 0.4, 4.1)); // roof, parapet
    solid.push(box(7, 7.2, 15, side * 13, 0, -12.4), box(7.4, 0.5, 15.4, side * 13, 7.1, -12.4)); // courtyard wings
    for (let i = 0; i < 2; i++) solid.push(box(9.8, 0.18, 0.28, side * 8.75, BASE + FLOOR_H * (i + 1) - 0.1, 4.06)); // string courses
  }
  solid.push(box(19, 6, 4, 0, 0, -21), box(19.4, 0.5, 4.4, 0, 5.9, -21)); // back range

  // Portal: a tall frame around a deep arch
  const portalH = H + 3.2;
  const portal = new THREE.Shape();
  portal.moveTo(-4.2, 0); portal.lineTo(4.2, 0); portal.lineTo(4.2, portalH); portal.lineTo(-4.2, portalH); portal.closePath();
  portal.holes.push(new THREE.Path(arch(5.2, 10.4, new THREE.Path()).getPoints(18)));
  solid.push(new THREE.ExtrudeGeometry(portal, { depth: 2.4, bevelEnabled: false, curveSegments: 18 }).translate(0, 0, 3.1));
  solid.push(box(8.4, portalH, 5, 0, 0, 0.2));
  for (let i = 0; i < 4; i++) solid.push(box(7 + i * 1.2, 0.2, 1 + i * 0.7, 0, 0.6 - i * 0.2, 5.6 + i * 0.35)); // steps
  solid.push(new THREE.CylinderGeometry(3.5, 3.7, 1.9, 24).translate(0, portalH + 0.95, 0.2));
  add(join(solid), white, true, clinic);

  // Blue tilework: bands, drum ring, dome
  const tiles: THREE.BufferGeometry[] = [box(8.5, 0.55, 0.12, 0, portalH - 1.3, 5.55), box(0.5, 11.4, 0.12, -3.5, 0.6, 5.55), box(0.5, 11.4, 0.12, 3.5, 0.6, 5.55), new THREE.CylinderGeometry(3.62, 3.62, 0.5, 24).translate(0, portalH + 1.5, 0.2)];
  for (const side of [-1, 1]) tiles.push(box(9.8, 0.4, 0.12, side * 8.75, H - 0.42, 4.06));
  const profile = [[3.35, 0], [3.62, 0.9], [3.5, 2], [2.9, 3.3], [1.7, 4.7], [0.5, 5.7], [0.01, 6.2]].map(([x, y]) => new THREE.Vector2(x, y));
  tiles.push(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(26), 40).translate(0, portalH + 1.9, 0.2));
  add(join(tiles), tile, false, clinic);
  add(join([new THREE.CylinderGeometry(0.07, 0.07, 1.7, 8).translate(0, portalH + 8.7, 0.2), new THREE.SphereGeometry(0.28, 14, 10).translate(0, portalH + 8.6, 0.2)]), roof, false, clinic);
  // Muqarnas-like steps inside the arch, and the door
  const niche: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) niche.push(new THREE.ExtrudeGeometry(ringArch(5.2 - i * 0.7, 10.4 - i * 0.95, 0.5), { depth: 0.5, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, 4.4 - i * 0.45));
  add(join(niche), soft, true, clinic);
  add(new THREE.ShapeGeometry(arch(2.6, 4.6) as THREE.Shape, 14).translate(0, BASE, 2.76), dark, false, clinic);

  // Courtyard: arcades, pool, trees
  const arcade: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) arcade.push(new THREE.ShapeGeometry(arch(2.2, 4.4) as THREE.Shape, 12).rotateY(side * -Math.PI / 2).translate(side * 9.46, 0.2, -6.9 - i * 3.5));
  for (const x of [-5.6, 0, 5.6]) arcade.push(new THREE.ShapeGeometry(arch(3, 4.6) as THREE.Shape, 12).translate(x, 0.2, -18.95));
  add(join(arcade), roof, false, clinic);
  add(new THREE.CylinderGeometry(3.2, 3.2, 0.7, 8).translate(0, 0.35, -11.5), white, true, clinic);
  add(new THREE.CylinderGeometry(2.7, 2.7, 0.1, 8).translate(0, 0.72, -11.5), water, false, clinic);
  add(new THREE.CylinderGeometry(0.35, 0.6, 1.6, 8).translate(0, 1.2, -11.5), white, true, clinic);
  const trees: THREE.BufferGeometry[] = [], stems: THREE.BufferGeometry[] = [];
  for (const [x, z, s] of [[-6.3, -7.6, 1.2], [6.3, -7.6, 1.3], [-6.3, -15.6, 1.35], [6.3, -15.6, 1.1], [-19, 9, 1.8], [19, 9, 1.7], [-23, 14, 1.5], [23, 14, 1.6], [-19, 19, 1.5], [19, 19, 1.8]]) {
    trees.push(new THREE.IcosahedronGeometry(s, 1).translate(x, 2 + s, z), new THREE.IcosahedronGeometry(s * 0.7, 1).translate(x + s * 0.7, 1.7 + s * 0.7, z + 0.3));
    stems.push(new THREE.CylinderGeometry(0.12, 0.17, 2.4, 6).translate(x, 1.2, z));
  }
  add(join(trees), leaf, false, clinic);
  add(join(stems), soft, false, clinic);

  // ---------- Windows: one per half hour ----------
  const paneShape = new THREE.ShapeGeometry(arch(1.7, 2.5) as THREE.Shape, 10);
  const frame = new THREE.ExtrudeGeometry(ringArch(1.9, 2.66, 0.2), { depth: 0.22, bevelEnabled: false, curveSegments: 10 });
  const bars = join([box(0.09, 2.2, 0.08, 0, 0, 0), box(1.6, 0.09, 0.08, 0, 1.15, 0)]);
  const frames: THREE.BufferGeometry[] = [];
  const panes: { floor: number; column: number; material: THREE.MeshBasicMaterial; glow: THREE.Mesh }[] = [];
  const dim = new THREE.Color(0x2c4a7c), lit = new THREE.Color(LIGHT), shut = new THREE.Color(0xcfcbbd);
  for (let floor = 0; floor < 3; floor++) COLUMNS.forEach((x, column) => {
    const y = BASE + floor * FLOOR_H + 0.62;
    const material = new THREE.MeshBasicMaterial({ color: dim.clone() });
    const pane = new THREE.Mesh(paneShape, material);
    pane.position.set(x, y, 3.45);
    clinic.add(pane);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.5), new THREE.MeshBasicMaterial({ color: LIGHT }));
    glow.position.set(x, y - 0.1, 4.15);
    glow.scale.x = 0.001;
    glow.visible = false;
    clinic.add(glow);
    frames.push(frame.clone().translate(x, y - 0.04, 3.92), bars.clone().translate(x, y, 3.55));
    panes.push({ floor, column, material, glow });
  });
  add(join(frames), white, false, clinic);

  // ---------- Camera ----------
  const position = new THREE.Vector3(), target = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3();
  let p = 0, width = 1, height = 1, dirty = true;
  const sway = { x: 0, y: 0 }, start = { x: 0, y: 0 };
  const swayX = gsap.quickTo(sway, "x", { duration: 1.2, ease: "power2" }), swayY = gsap.quickTo(sway, "y", { duration: 1.2, ease: "power2" });
  const posCurve = new THREE.CatmullRomCurve3(PATH.map(([, v]) => new THREE.Vector3(...v)), false, "centripetal");
  const lookCurve = new THREE.CatmullRomCurve3(PATH.map(([, , v]) => new THREE.Vector3(...v)), false, "centripetal");

  const aim = () => {
    let i = PATH.findIndex(([t]) => t >= p); if (i < 1) i = 1;
    const t0 = PATH[i - 1][0], t1 = PATH[i][0], u = (i - 1 + gsap.utils.clamp(0, 1, (p - t0) / (t1 - t0))) / (PATH.length - 1);
    posCurve.getPoint(u, position); lookCurve.getPoint(u, target);
    // On tall, narrow screens step back so the whole front still fits.
    const back = width < height ? 1 + (height / width - 1) * 0.62 : 1;
    position.sub(target).multiplyScalar(back).add(target);
    const reach = position.distanceTo(target), fog = scene.fog as THREE.Fog;
    fog.near = reach * 0.95; fog.far = reach + 270; // the clinic stays crisp at any distance
    // Starts inside the headline's window, then makes room for the words: beside them, or above on a phone.
    const t = gsap.utils.clamp(0, 1, p / 0.14), near = gsap.utils.clamp(0, 1, (p - 0.7) / 0.08);
    const ox = width > 1000 ? -width * (0.14 + 0.05 * near) : 0, oy = width > 1000 ? 0 : height * 0.14;
    camera.setViewOffset(width, height, gsap.utils.interpolate(width / 2 - start.x, ox, t), gsap.utils.interpolate(height / 2 - start.y, oy, t), width, height);
    a.set(sway.x * reach * 0.045, sway.y * reach * 0.03, 0);
    camera.position.copy(position).add(a);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  };

  const tick = (time: number) => {
    if (p < 0.2) { sway.x += Math.sin(time * 0.25) * 0.0006; dirty = true; }
    if (!dirty && !gsap.isTweening(sway)) return;
    dirty = false;
    aim();
    renderer.render(scene, camera);
  };
  gsap.ticker.add(tick);

  const api: ClinicScene = {
    progress(next) { if (next !== p) { p = next; dirty = true; } },
    show(taken, date, times, animate) {
      for (const pane of panes) {
        const doctor = 3 - pane.floor, // the first doctor is on the top floor
          time = times[doctor]?.[pane.column];
        const state = !time ? shut : taken.has(`${doctor} ${date}T${time}`) ? lit : dim;
        const on = state === lit ? 1 : 0.001;
        gsap.killTweensOf([pane.material.color, pane.glow.scale]);
        pane.glow.visible = on === 1;
        if (!animate) { pane.material.color.copy(state); pane.glow.scale.x = on; continue; }
        const delay = pane.column * 0.05 + pane.floor * 0.07;
        gsap.to(pane.material.color, { r: state.r, g: state.g, b: state.b, duration: 0.5, delay, onUpdate: () => { dirty = true; } });
        gsap.to(pane.glow.scale, { x: on, duration: 0.5, delay, ease: "back.out(2)" });
      }
      dirty = true;
    },
    place(point) {
      b.set(...(ANCHORS[point] as unknown as [number, number, number])).project(camera);
      camera.getWorldDirection(up);
      return { x: ((b.x + 1) / 2) * width, y: ((1 - b.y) / 2) * height, visible: b.z < 1 };
    },
    pointer(x, y) { swayX(x); swayY(y); },
    focus(x, y) { start.x = x; start.y = y; dirty = true; },
    resize() {
      width = canvas.clientWidth; height = canvas.clientHeight;
      if (!width || !height) return;
      if (!start.x) { start.x = width / 2; start.y = height / 2; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, width < 800 ? 1.75 : 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      dirty = true;
    },
    dispose() {
      gsap.ticker.remove(tick);
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
      renderer.dispose();
    },
  };

  api.resize();
  aim();
  renderer.render(scene, camera);
  sun.shadow.autoUpdate = false; // nothing in the model moves, so shadows are drawn once
  return api;
}

/** The outline of an arch with the same arch cut out of it. */
function ringArch(w: number, h: number, thickness: number) {
  const outer = arch(w, h) as THREE.Shape;
  outer.holes.push(new THREE.Path(arch(w - thickness * 2, h - thickness, new THREE.Path()).getPoints(14)));
  return outer;
}
