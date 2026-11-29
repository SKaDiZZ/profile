import * as THREE from "three";

export const ORANGE = "#ff4d1a";
// HDR colours above 1.0: only these cross the bloom threshold
export const GLOW = new THREE.Color(ORANGE).multiplyScalar(6);
export const GLOW_SOFT = new THREE.Color(ORANGE).multiplyScalar(2.2);
export const WARM_GLOW = new THREE.Color(1.0, 0.62, 0.32).multiplyScalar(3.6);
export const BULB_GLOW = new THREE.Color(1.0, 0.75, 0.5).multiplyScalar(7);

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function radialTexture(inner = "rgba(255,226,200,0.55)", mid = "rgba(255,160,110,0.18)") {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.45, mid);
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
