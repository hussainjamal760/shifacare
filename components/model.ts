// Shapes and colours shared by the clinic and its doctors, so both look like one architect's model.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const INK = 0x15315f, IVORY = 0xf1eee3, WALL = 0xfbf9f2, TILE = 0x1f9fb0, LIGHT = 0xd9f24b, ROOF = 0x24406f;

/** A pointed arch standing on y = 0. */
export function arch(w: number, h: number, shape: THREE.Shape | THREE.Path = new THREE.Shape()) {
  const r = w / 2, spring = h - w * 0.62;
  shape.moveTo(-r, 0); shape.lineTo(-r, spring);
  shape.quadraticCurveTo(-r, h - w * 0.2, 0, h);
  shape.quadraticCurveTo(r, h - w * 0.2, r, spring);
  shape.lineTo(r, 0); shape.lineTo(-r, 0);
  return shape;
}


export const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

/** Several shapes of one material become one mesh, which is far quicker to draw. */
export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((p) => { const g = p.index ? p.toNonIndexed() : p; g.deleteAttribute("uv"); return g; }));

/** The outline of an arch with the same arch cut out of it. */
export function ringArch(w: number, h: number, thickness: number) {
  const outer = arch(w, h) as THREE.Shape;
  outer.holes.push(new THREE.Path(arch(w - thickness * 2, h - thickness, new THREE.Path()).getPoints(14)));
  return outer;
}
