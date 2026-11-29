import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";

/**
 * The desk monitor loops a time-lapse of the "Speed coding: brick breaker" video. Click it (the loft
 * fires "screen:open"): the camera flies up square to the monitor and the real YouTube player takes
 * over, pinned exactly over the screen, with sound (the loft's own sound ducks meanwhile). Esc, the
 * close button or a scroll flies back out.
 */

export const SCREEN_VIDEO_TITLE = "Speed coding: brick breaker";
const VIDEO_ID = "N8jMzuNdSew";
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
const CW = 768; // the screen texture's width; its height follows the screen's own aspect
const VIDEO_ASPECT = 16 / 9;

/** The largest 16:9 rectangle centred in a w x h box. */
const fit = (w: number, h: number) => {
  const fw = Math.min(w, h * VIDEO_ASPECT);
  const fh = fw / VIDEO_ASPECT;
  return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
};

function makeVideo(reduced: boolean) {
  const v = document.createElement("video");
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = reduced ? "none" : "auto";
  for (const [src, type] of [
    [`${BASE}video/brick-breaker.webm`, "video/webm"],
    [`${BASE}video/brick-breaker.mp4`, "video/mp4"],
  ]) {
    const s = document.createElement("source");
    s.src = src;
    s.type = type;
    v.appendChild(s);
  }
  return v;
}

/** The real player, as DOM pinned over the screen while zoomed in. */
function makePlayer(onClose: () => void) {
  const root = document.createElement("div");
  root.className = "screen-player";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", SCREEN_VIDEO_TITLE);
  const frame = document.createElement("iframe");
  frame.title = SCREEN_VIDEO_TITLE;
  frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.src = `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&playsinline=1&modestbranding=1`;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn screen-close";
  close.innerHTML = `<span aria-hidden="true">←</span> Back to the loft <span class="screen-key" aria-hidden="true">Esc</span>`;
  close.addEventListener("click", onClose);
  root.append(frame, close);
  document.body.appendChild(root);
  return { root, frame, close };
}

export function screenPlane(mesh: THREE.Mesh) {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry;
  const pos = g.getAttribute("position");
  const index = g.getIndex();
  const tri = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
  const triCount = (index ? index.count : pos.count) / 3;
  // vertices welded by position, so UV seams don't split a piece
  const key = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(a, r);
    return r;
  };
  const join = (a: string, b: string) => parent.set(find(a), find(b));
  for (let t = 0; t < triCount; t++) {
    const ks = [0, 1, 2].map((k) => key(tri(t, k)));
    ks.forEach((k) => parent.has(k) || parent.set(k, k));
    join(ks[0], ks[1]);
    join(ks[1], ks[2]);
  }
  // area per piece, in world space
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const world = (i: number, v: THREE.Vector3) => v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
  const pieces = new Map<string, { area: number; normal: THREE.Vector3; tris: number[] }>();
  for (let t = 0; t < triCount; t++) {
    world(tri(t, 0), a);
    world(tri(t, 1), b);
    world(tri(t, 2), c);
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const root = find(key(tri(t, 0)));
    const p = pieces.get(root) ?? { area: 0, normal: new THREE.Vector3(), tris: [] };
    p.area += n.length() / 2;
    p.normal.add(n);
    p.tris.push(t);
    pieces.set(root, p);
  }
  const main = [...pieces.values()].sort((x, y) => y.area - x.area)[0];
  const normal = main.normal.lengthSq() > 1e-12 ? main.normal.clone().normalize() : new THREE.Vector3(0, 0, 1);
  // extents in the screen's own frame
  const side = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, side).normalize();
  const pts: THREE.Vector3[] = [];
  for (const t of main.tris) for (let k = 0; k < 3; k++) pts.push(world(tri(t, k), new THREE.Vector3()));
  const mid = pts.reduce((m, p) => m.add(p), new THREE.Vector3()).divideScalar(pts.length);
  let s0 = Infinity, s1 = -Infinity, u0 = Infinity, u1 = -Infinity, depth = -Infinity;
  for (const p of pts) {
    const d = p.clone().sub(mid);
    s0 = Math.min(s0, d.dot(side));
    s1 = Math.max(s1, d.dot(side));
    u0 = Math.min(u0, d.dot(up));
    u1 = Math.max(u1, d.dot(up));
    depth = Math.max(depth, d.dot(normal));
  }
  // face the room (the mesh's winding may point either way)
  const center = mid.clone().addScaledVector(side, (s0 + s1) / 2).addScaledVector(up, (u0 + u1) / 2);
  if (normal.dot(new THREE.Vector3(0, center.y, 0).sub(center)) < 0) normal.negate();
  const face = center.clone().addScaledVector(normal, Math.max(0, depth) + 0.001);
  const hw = (s1 - s0) / 2, hh = (u1 - u0) / 2;
  const corners = [
    [-1, -1], [1, -1], [1, 1], [-1, 1],
  ].map(([x, y]) => face.clone().addScaledVector(side, x * hw).addScaledVector(up, y * hh));
  return { center: face, normal, w: hw * 2, h: hh * 2, corners };
}

export function DeskScreen({ mesh }: { mesh: THREE.Mesh }) {
  const { camera, size } = useThree();
  const reduced = stage().reduced;
  const [open, setOpen] = useState(false);
  const player = useRef<ReturnType<typeof makePlayer> | null>(null);
  const live = useRef(false);
  const lastDraw = useRef(-1);

  // where the screen is. The mesh can hold more than one display (the pack's phone shares it), so take
  // its largest connected piece, and from its triangles the plane it lies in and its four corners
  const geo = useMemo(() => screenPlane(mesh), [mesh]);

  // the screen's texture: a canvas at the screen's aspect, the video (or its poster) fitted inside it
  const view = useMemo(() => {
    const CH = Math.round(CW / Math.max(0.5, Math.min(3, geo.w / geo.h)));
    const box = fit(CW, CH);
    const canvas = document.createElement("canvas");
    canvas.width = CW;
    canvas.height = CH;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, CW, CH);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false; // glTF UVs: v runs top-down
    const video = makeVideo(reduced);
    const poster = new Image();
    const draw = (src: CanvasImageSource) => {
      g.drawImage(src, box.x, box.y, box.w, box.h);
      tex.needsUpdate = true;
    };
    poster.onload = () => video.readyState < 2 && draw(poster);
    poster.src = `${BASE}video/brick-breaker.webp`;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.78, 0.78, 0.78), toneMapped: false });
    return { tex, video, draw, mat };
  }, [reduced, geo]);

  useEffect(() => {
    mesh.material = view.mat;
  }, [mesh, view]);

  // the loop plays muted from the start (not under reduced motion: the poster stays)
  useEffect(() => {
    if (reduced) return;
    view.video.play().catch(() => {
      const retry = () => view.video.play().catch(() => {});
      window.addEventListener("pointerdown", retry, { once: true });
    });
    return () => view.video.pause();
  }, [view, reduced]);

  useEffect(() => {
    const onOpen = () => {
      sound.whoosh();
      setOpen(true);
    };
    window.addEventListener("screen:open", onOpen);
    return () => {
      window.removeEventListener("screen:open", onOpen);
      view.tex.dispose();
      view.mat.dispose();
    };
  }, [view]);

  // where the camera parks: square on to the screen, far enough that it fills ~80% of the view
  const focusPose = (): NonNullable<ReturnType<typeof stage>["focus"]> => {
    const cam = camera as THREE.PerspectiveCamera;
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fill = size.width < size.height ? 0.92 : 0.8;
    const d = Math.max(geo.h / fill / (2 * t), geo.w / fill / (2 * t * cam.aspect));
    const p = geo.center.clone().addScaledVector(geo.normal, d);
    return { p: [p.x, p.y, p.z], l: [geo.center.x, geo.center.y, geo.center.z] };
  };

  useEffect(() => {
    if (!open) return;
    const s = stage();
    const html = document.documentElement;
    const close = () => setOpen(false);
    s.focus = focusPose();
    html.classList.add("is-zoomed");
    sound.duck(true);
    view.video.pause();
    live.current = false;
    player.current = makePlayer(close);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    let wheel = 0;
    const onWheel = (e: WheelEvent) => {
      wheel += Math.abs(e.deltaY);
      if (wheel > 60) close();
    };
    let y0 = 0;
    const onTouchStart = (e: TouchEvent) => (y0 = e.touches[0]?.clientY ?? 0);
    const onTouchMove = (e: TouchEvent) => Math.abs((e.touches[0]?.clientY ?? 0) - y0) > 40 && close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    const focusClose = setTimeout(() => player.current?.close.focus({ preventScroll: true }), 300);
    return () => {
      clearTimeout(focusClose);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      player.current?.root.remove(); // removing the iframe stops the video and its sound
      player.current = null;
      s.focus = null;
      html.classList.remove("is-zoomed");
      sound.duck(false);
      if (!reduced) view.video.play().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // keep the parked pose right after a resize
  useEffect(() => {
    if (open) stage().focus = focusPose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height]);

  const pt = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const s = stage();
    // the loop: drawn at the video's own ~20 fps, only while the desk can be seen
    const v = view.video;
    if (!reduced && v.readyState >= 2 && (s.key < 2.6 || open) && clock.elapsedTime - lastDraw.current > 0.045) {
      lastDraw.current = clock.elapsedTime;
      view.draw(v);
    }

    // pin the player over the screen's on-screen rectangle (16:9 fitted inside it); reveal it
    // once the camera has arrived
    const p = player.current;
    if (!p) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of geo.corners) {
      pt.copy(c).project(camera);
      const x = ((pt.x + 1) / 2) * size.width;
      const y = ((1 - pt.y) / 2) * size.height;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const r = fit(x1 - x0, y1 - y0);
    Object.assign(p.frame.style, { left: `${x0 + r.x}px`, top: `${y0 + r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    p.close.style.top = `${Math.min(size.height - 56, y1 + 18)}px`;
    const f = s.focus;
    if (!live.current && f && camera.position.distanceTo(pt.set(...f.p)) < 0.04) {
      live.current = true;
      p.root.classList.add("is-live");
    }
  });

  return null;
}
