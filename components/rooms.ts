// Three rooms of the clinic side by side, one per doctor. The camera glides to whoever the
// conversation is about. Figures are plain, faceless scale models, like those in an architect's maquette.
import * as THREE from "three";
import gsap from "gsap";
import { INK, IVORY, LIGHT, ROOF, TILE, WALL, arch, box, join, ringArch } from "./model.ts";

const BAY = 5.4;
const SKIN = 0xc9987a, HAIR = 0x2a2430;

export type Rooms = {
  visit(doctorId: number, animate: boolean): void;
  /** The doctor looks at the clipboard while checking, and nods when something is done. */
  react(mood: "idle" | "checking" | "done"): void;
  /** The six windows behind the doctor show one day. null means not in that day. */
  windows(doctorId: number, lit: boolean[] | null): void;
  pointer(x: number, y: number): void;
  resize(): void;
  dispose(): void;
};

type Figure = { body: THREE.Group; head: THREE.Group; right: THREE.Group; left: THREE.Group };

export function createRooms(canvas: HTMLCanvasElement): Rooms {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(IVORY);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d4c6, 2.2));
  const sun = new THREE.DirectionalLight(0xfff5e0, 1.9);
  sun.position.set(-3.4, 5.4, 6.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 4.4, bottom: -2, near: 0.5, far: 18 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 6;
  scene.add(sun, sun.target);

  const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
  const M = { wall: mat(WALL), soft: mat(0xf2efe4), ink: mat(INK), roof: mat(ROOF), tile: mat(TILE), light: mat(LIGHT), skin: mat(SKIN), hair: mat(HAIR), coat: mat(0xffffff), wood: mat(0xd8c7a6) };
  const line = new THREE.LineBasicMaterial({ color: 0x9a9a92, transparent: true, opacity: 0.55 });
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, lines = false) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    if (lines) parent.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 24), line));
    return mesh;
  };

  // ---------- Rooms ----------
  const panes: THREE.MeshBasicMaterial[][] = [];
  add(scene, box(40, 0.1, 12, 0, -0.1, 1), M.soft);
  for (let i = 0; i < 3; i++) {
    const room = new THREE.Group();
    room.position.x = (i - 1) * BAY;
    scene.add(room);
    const front = new THREE.Shape();
    front.moveTo(-BAY / 2, 0); front.lineTo(BAY / 2, 0); front.lineTo(BAY / 2, 7); front.lineTo(-BAY / 2, 7); front.closePath();
    front.holes.push(new THREE.Path(arch(3.7, 4.75, new THREE.Path()).getPoints(20)));
    add(room, new THREE.ExtrudeGeometry(front, { depth: 0.5, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.5), M.wall, true);
    add(room, new THREE.ExtrudeGeometry(ringArch(4.1, 5.02, 0.16), { depth: 0.07, bevelEnabled: false, curveSegments: 20 }), M.tile);
    // Alcove: back wall with six small windows, side walls, plinth
    add(room, join([box(0.2, 5, 2, -1.95, 0, -1.5), box(0.2, 5, 2, 1.95, 0, -1.5), box(4.1, 0.2, 2, 0, 4.8, -1.5), box(4.1, 5, 0.2, 0, 0, -2.5)]), M.soft);
    add(room, new THREE.CylinderGeometry(0.95, 1.02, 0.14, 40).translate(0, 0.07, 0.15), M.wall, true);
    const row: THREE.MeshBasicMaterial[] = [];
    const frames: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 6; k++) {
      const x = -1.5 + k * 0.6, y = 2.42;
      const material = new THREE.MeshBasicMaterial({ color: 0x2c4a7c });
      const pane = new THREE.Mesh(new THREE.ShapeGeometry(arch(0.36, 0.62) as THREE.Shape, 8), material);
      pane.position.set(x, y, -2.385);
      room.add(pane);
      row.push(material);
      frames.push(new THREE.ExtrudeGeometry(ringArch(0.44, 0.69, 0.045), { depth: 0.05, bevelEnabled: false, curveSegments: 8 }).translate(x, y - 0.03, -2.39), box(0.022, 0.56, 0.02, x, y, -2.375), box(0.34, 0.022, 0.02, x, y + 0.27, -2.375));
    }
    add(room, join(frames), M.wall);
    panes.push(row);
  }

  // ---------- Figures ----------
  const tube = (points: [number, number, number][], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 24, r, 10);
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 28, 20).scale(sx, sy, sz).translate(x, y, z);

  /** A person in a long white coat, 1.75 m tall, facing +z. */
  function person(parent: THREE.Object3D, look: { shirt: THREE.Material; scale?: number }): Figure {
    const body = new THREE.Group(), head = new THREE.Group(), right = new THREE.Group(), left = new THREE.Group();
    parent.add(body);
    body.scale.setScalar(look.scale ?? 1);
    for (const side of [-1, 1]) {
      add(body, new THREE.CylinderGeometry(0.068, 0.055, 0.78, 16).translate(side * 0.088, 0.46, 0), M.ink);
      add(body, ball(0.07, side * 0.09, 0.05, 0.045, 0.9, 0.62, 1.7), M.hair);
    }
    const coat = [[0.215, 0.5], [0.212, 0.62], [0.19, 0.86], [0.168, 1.04], [0.178, 1.18], [0.2, 1.32], [0.19, 1.4], [0.13, 1.455], [0.062, 1.49]].map(([x, y]) => new THREE.Vector2(x, y));
    const profile = new THREE.SplineCurve(coat).getPoints(40);
    add(body, new THREE.LatheGeometry(profile, 44).scale(1, 1, 0.68), M.coat);
    add(body, new THREE.CircleGeometry(0.214, 32).rotateX(Math.PI / 2).scale(1, 1, 0.68).translate(0, 0.505, 0), M.soft);
    // The open coat: shirt showing in a long V, edged by two lapels
    const shirt = new THREE.Shape([new THREE.Vector2(0, 1.0), new THREE.Vector2(0.07, 1.44), new THREE.Vector2(-0.07, 1.44)]);
    const curve = (g: THREE.BufferGeometry, lift: number) => { const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = radius(profile, y); const x = p.getX(i); p.setZ(i, Math.sqrt(Math.max(0, r * r - x * x)) * 0.68 + lift); } g.computeVertexNormals(); return g; };
    add(body, curve(subdivide(shirt, 14), 0.004), look.shirt);
    for (const side of [-1, 1]) add(body, tube([[side * 0.074, 1.44, 0.07], [side * 0.05, 1.25, 0.142], [0.004 * side, 1.0, 0.121], [0.004 * side, 0.52, 0.148]], 0.0065), M.ink);
    for (const side of [-1, 1]) add(body, box(0.085, 0.008, 0.012, side * 0.105, 0.83, 0.112), M.ink); // pockets
    add(body, box(0.05, 0.028, 0.01, 0.1, 1.245, 0.117), M.light); // badge

    add(body, new THREE.CylinderGeometry(0.044, 0.05, 0.11, 16).translate(0, 1.51, 0), M.skin);
    head.position.set(0, 1.55, 0);
    add(head, ball(0.1, 0, 0.1, 0.008, 0.9, 1.18, 0.98), M.skin);
    body.add(head);

    for (const [group, side] of [[left, 1], [right, -1]] as const) {
      group.position.set(side * 0.178, 1.385, 0);
      add(group, tube([[0, 0.01, 0], [side * 0.05, -0.12, 0.005], [side * 0.062, -0.29, 0.03], [side * 0.02, -0.4, 0.15], [-side * 0.055, -0.4, 0.232]], 0.046), M.coat);
      add(group, ball(0.046, 0, 0, 0), M.coat);
      add(group, ball(0.036, -side * 0.085, -0.4, 0.262, 1, 0.82, 1.15), M.skin);
      body.add(group);
    }
    return { body, head, right, left };
  }

  const stethoscope = (f: Figure) => {
    add(f.body, tube([[-0.07, 1.42, -0.06], [-0.1, 1.4, 0.05], [-0.06, 1.24, 0.15], [0.0, 1.17, 0.158], [0.055, 1.25, 0.15], [0.1, 1.4, 0.05], [0.07, 1.42, -0.06]], 0.0095), M.ink);
    add(f.body, tube([[0, 1.17, 0.158], [-0.012, 1.1, 0.152], [0.008, 1.05, 0.15]], 0.0085), M.ink);
    add(f.body, new THREE.CylinderGeometry(0.026, 0.026, 0.014, 20).rotateX(Math.PI / 2).translate(0.008, 1.03, 0.15), M.light);
  };
  const clipboard = (f: Figure) => {
    const board = new THREE.Group();
    add(board, box(0.21, 0.28, 0.012, 0, 0, 0), M.wood);
    add(board, box(0.18, 0.235, 0.006, 0, 0.014, 0.008), M.coat);
    add(board, box(0.07, 0.022, 0.02, 0, 0.262, 0.006), M.ink);
    for (let i = 0; i < 4; i++) add(board, box(i === 1 ? 0.08 : 0.13, 0.008, 0.004, i === 1 ? -0.025 : 0, 0.07 + i * 0.04, 0.012), M.roof);
    board.position.set(-0.12, -0.45, 0.27);
    board.rotation.set(-0.95, 0, 0);
    f.left.add(board);
  };

  const rooms = scene.children.filter((c): c is THREE.Group => c instanceof THREE.Group);
  const stand = rooms.map((room) => { const g = new THREE.Group(); g.position.set(0, 0.14, 0.2); g.scale.setScalar(1.36); room.add(g); return g; });

  // Dr. Nadia, general physician: hair in a bun, stethoscope, clipboard
  const nadia = person(stand[0], { shirt: M.tile });
  add(nadia.head, ball(0.108, 0, 0.122, -0.016, 0.93, 1.1, 0.98), M.hair);
  add(nadia.head, ball(0.1, 0, 0.088, 0.021, 0.84, 1.1, 0.9), M.skin);
  add(nadia.head, ball(0.052, 0, 0.19, -0.1), M.hair);
  stethoscope(nadia); clipboard(nadia);

  // Dr. Kashif, dentist: short hair and beard, with a large model tooth
  const kashif = person(stand[1], { shirt: M.roof });
  add(kashif.head, ball(0.106, 0, 0.142, -0.014, 0.93, 1.0, 1), M.hair);
  add(kashif.head, ball(0.1, 0, 0.1, 0.022, 0.86, 0.95, 0.9), M.skin);
  add(kashif.head, ball(0.088, 0, 0.036, 0.016, 0.92, 0.72, 0.98), M.hair);
  const mirror = new THREE.Group();
  add(mirror, tube([[0, 0, 0], [0, 0.12, 0], [0, 0.2, 0.01]], 0.007), M.ink);
  add(mirror, new THREE.CylinderGeometry(0.028, 0.028, 0.01, 20).rotateX(1.1).translate(0, 0.222, 0.02), M.light);
  mirror.position.set(0.085, -0.4, 0.27); mirror.rotation.x = -0.25;
  kashif.right.add(mirror);
  add(stand[1], box(0.34, 0.62, 0.34, 0.66, -0.14, 0.02), M.wall, true);
  const tooth = new THREE.Group();
  add(tooth, ball(0.15, 0, 0.25, 0, 1, 0.82, 0.9), M.coat);
  for (const [x, z] of [[-0.075, 0.06], [0.075, 0.06], [-0.075, -0.06], [0.075, -0.06]]) { add(tooth, ball(0.072, x, 0.335, z), M.coat); add(tooth, new THREE.ConeGeometry(0.055, 0.22, 16).rotateX(Math.PI).translate(x * 1.05, 0.11, z), M.coat); }
  tooth.position.set(0.66, 0.48, 0.02);
  stand[1].add(tooth);

  // Dr. Amna, paediatrician: headscarf, with a small patient beside her
  const amna = person(stand[2], { shirt: M.soft });
  add(amna.head, ball(0.121, 0, 0.105, -0.012, 0.94, 1.17, 1), M.tile);
  add(amna.head, ball(0.1, 0, 0.1, 0.037, 0.78, 1.0, 0.92), M.skin);
  const drape = new THREE.SplineCurve([[0.1, 1.6], [0.108, 1.53], [0.135, 1.47], [0.192, 1.4], [0.205, 1.33]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(18);
  add(amna.body, new THREE.LatheGeometry(drape, 40).scale(1, 1, 0.8), new THREE.MeshLambertMaterial({ color: TILE, side: THREE.DoubleSide }));
  stethoscope(amna);
  const child = new THREE.Group();
  child.position.set(0.52, 0, 0.12); child.rotation.y = -0.35;
  stand[2].add(child);
  for (const side of [-1, 1]) { add(child, new THREE.CylinderGeometry(0.045, 0.04, 0.4, 12).translate(side * 0.055, 0.24, 0), M.roof); add(child, ball(0.048, side * 0.056, 0.035, 0.03, 0.9, 0.65, 1.6), M.hair); add(child, tube([[side * 0.11, 0.74, 0], [side * 0.165, 0.6, 0.02], [side * 0.15, 0.47, 0.06]], 0.03), M.light); add(child, ball(0.027, side * 0.146, 0.45, 0.066), M.skin); }
  add(child, new THREE.LatheGeometry(new THREE.SplineCurve([[0.125, 0.4], [0.122, 0.55], [0.125, 0.68], [0.09, 0.78], [0.04, 0.81]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(20), 30).scale(1, 1, 0.75), M.light);
  add(child, ball(0.094, 0, 0.91, 0, 0.94, 1.08, 0.98), M.skin);
  add(child, ball(0.099, 0, 0.94, -0.016, 0.95, 1, 0.98), M.hair);

  const people = [nadia, kashif, amna];
  people.forEach((f, i) => { f.body.rotation.y = i === 1 ? -0.16 : 0.12; });

  // ---------- Life ----------
  let at = 0, width = 1, height = 1, dirty = 2;
  const eye = { x: -BAY }, sway = { x: 0, y: 0 };
  const sx = gsap.quickTo(sway, "x", { duration: 0.9, ease: "power2" }), sy = gsap.quickTo(sway, "y", { duration: 0.9, ease: "power2" });
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let thinking: gsap.core.Timeline | null = null;

  const tick = (time: number) => {
    if (document.hidden) return;
    if (calm && dirty <= 0) return;
    dirty--;
    const f = people[at];
    if (!calm) {
      f.body.scale.y = 1 + Math.sin(time * 1.7) * 0.0035; // breathing
      f.head.rotation.y = sway.x * 0.38;
      if (!thinking) f.head.rotation.x = -sway.y * 0.16;
      tooth.rotation.y = time * 0.35;
      child.rotation.z = Math.sin(time * 1.3) * 0.012;
    }
    const tall = width / height < 0.72;
    const small = width < 200; // the thumbnail on phones
    const distance = small ? 7.2 : tall ? 11.2 : 9.8;
    camera.position.set(eye.x + sway.x * 0.35, 1.72 + sway.y * 0.16, distance);
    camera.lookAt(eye.x, small ? 1.35 : 1.98, 0);
    sun.position.x = eye.x - 3.4; sun.target.position.set(eye.x, 1, 0);
    renderer.render(scene, camera);
  };
  gsap.ticker.add(tick);

  const api: Rooms = {
    visit(doctorId, animate) {
      const next = doctorId - 1;
      const x = (next - 1) * BAY;
      if (next === at && eye.x === x) return;
      at = next; dirty = 4;
      gsap.killTweensOf(eye);
      if (!animate || calm) { eye.x = x; return; }
      gsap.to(eye, { x, duration: 1.15, ease: "power3.inOut", onUpdate: () => { dirty = 2; } });
      const f = people[at];
      gsap.fromTo(f.body.rotation, { y: 0.9 }, { y: at === 1 ? -0.16 : 0.12, duration: 1.1, delay: 0.35, ease: "power2.out" });
      // A small wave hello
      gsap.timeline({ delay: 0.95 }).to(f.right.rotation, { z: -1.5, x: -0.7, duration: 0.45, ease: "power2.out" }).to(f.right.rotation, { z: -1.15, duration: 0.16, yoyo: true, repeat: 3, ease: "sine.inOut" }).to(f.right.rotation, { z: 0, x: 0, duration: 0.5, ease: "power2.inOut" });
    },
    react(mood) {
      if (calm) return;
      const f = people[at];
      if (mood === "checking" && !thinking) {
        thinking = gsap.timeline({ repeat: -1, yoyo: true }).to(f.head.rotation, { x: 0.34, duration: 0.5, ease: "power2.out" }).to(f.left.rotation, { x: -0.24, duration: 0.5, ease: "power2.out" }, 0).to(f.head.rotation, { x: 0.26, duration: 0.6, ease: "sine.inOut" });
        return;
      }
      if (mood === "checking") return;
      thinking?.kill(); thinking = null;
      for (const p of people) gsap.to([p.left.rotation, p.head.rotation], { x: 0, duration: 0.4, overwrite: true });
      if (mood === "done") gsap.timeline({ delay: 0.1 }).to(f.head.rotation, { x: 0.3, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut" });
    },
    windows(doctorId, lit) {
      panes[doctorId - 1].forEach((m, i) => {
        const c = new THREE.Color(!lit ? 0xcfcbbd : lit[i] ? LIGHT : 0x2c4a7c);
        gsap.to(m.color, { r: c.r, g: c.g, b: c.b, duration: calm ? 0 : 0.4, delay: calm ? 0 : i * 0.06, onUpdate: () => { dirty = 2; } });
      });
    },
    pointer(x, y) { if (!calm) { sx(x); sy(y); } },
    resize() {
      width = canvas.clientWidth; height = canvas.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // The appointments card covers the bottom of the room, so the doctor stands above it.
      const card = canvas.parentElement?.querySelector<HTMLElement>(".visits"), covered = card && getComputedStyle(card).position === "absolute" ? card.offsetHeight : 0;
      camera.setViewOffset(width, height, 0, covered * 0.42, width, height);
      camera.updateProjectionMatrix();
      dirty = 3;
    },
    dispose() {
      thinking?.kill();
      gsap.ticker.remove(tick);
      gsap.killTweensOf([eye, sway]);
      scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      renderer.dispose();
    },
  };
  api.resize();
  return api;
}

/** The coat's radius at a given height, so flat details can lie on its surface. */
function radius(profile: THREE.Vector2[], y: number): number {
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i];
    if (y >= a.y && y <= b.y) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1);
  }
  return profile.at(-1)!.x;
}

/** Cuts a triangle into rows so it can bend around the body. */
function subdivide(shape: THREE.Shape, rows: number): THREE.BufferGeometry {
  const [tip, r, l] = shape.getPoints(), points: number[] = [], index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, a = new THREE.Vector2().lerpVectors(tip, l, t), b = new THREE.Vector2().lerpVectors(tip, r, t);
    for (let k = 0; k <= 6; k++) { const p = new THREE.Vector2().lerpVectors(a, b, k / 6); points.push(p.x, p.y, 0); }
  }
  for (let i = 0; i < rows; i++) for (let k = 0; k < 6; k++) { const a = i * 7 + k, b = a + 1, c = a + 7, d = c + 1; index.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(index);
  return g;
}
