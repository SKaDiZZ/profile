import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";

/**
 * Interaction affordance: when the pointer is over something clickable in the loft,
 * draw a hatched volume around it, hairline edges, orange corner ticks, and a
 * bracketed label that follows the cursor.
 */

const hatchVert = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const hatchFrag = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vWorld;
  void main() {
    float s = fract((vWorld.x + vWorld.y - vWorld.z) * 20.0);
    float line = smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.14, 0.2, s));
    gl_FragColor = vec4(vec3(1.0), (0.03 + line * 0.28) * uOpacity);
  }
`;

export type HoverTarget = { box: THREE.Box3; label: string } | null;

export function HoverBox({ target }: { target: HoverTarget }) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef<HoverTarget>(null);
  const fade = useRef(0);

  const hatch = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: hatchVert,
        fragmentShader: hatchFrag,
        uniforms: { uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        // only the far faces, hidden by the object itself: a hatched backdrop, the object stays clear
        depthTest: true,
        side: THREE.BackSide,
      }),
    [],
  );
  const edgeMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#f2f2f2", transparent: true, opacity: 0, depthTest: false, toneMapped: false }), []);
  const tickMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#ff4d1a", transparent: true, opacity: 0, depthTest: false, toneMapped: false }), []);
  const unitBox = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(unitBox), [unitBox]);
  // corner ticks: three short arms at each of the 8 corners of a unit cube
  const ticks = useMemo(() => {
    const pts: number[] = [];
    const arm = 0.22;
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
      pts.push(x, y, z, x - Math.sign(x) * arm, y, z);
      pts.push(x, y, z, x, y - Math.sign(y) * arm, z);
      pts.push(x, y, z, x, y, z - Math.sign(z) * arm);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  // cursor label (DOM), only for fine pointers
  const label = useMemo(() => {
    const el = document.createElement("div");
    el.className = "hover-label mono";
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    return el;
  }, []);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      label.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 18}px)`;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      label.remove();
    };
  }, [label]);

  useEffect(() => {
    if (target) {
      shown.current = target;
      label.textContent = `[${target.label}]`;
    }
    label.classList.toggle("is-on", !!target);
  }, [target, label]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const goal = target ? 1 : 0;
    fade.current = stage().reduced ? goal : fade.current + (goal - fade.current) * Math.min(1, dt * 14);
    const t = shown.current;
    g.visible = fade.current > 0.01 && !!t;
    if (!t) return;
    const size = t.box.getSize(new THREE.Vector3());
    const center = t.box.getCenter(new THREE.Vector3());
    // grow slightly as it appears
    const k = 0.96 + 0.04 * fade.current;
    g.position.copy(center);
    g.scale.set(size.x * k, size.y * k, size.z * k);
    hatch.uniforms.uOpacity.value = fade.current;
    edgeMat.opacity = 0.45 * fade.current;
    tickMat.opacity = 0.9 * fade.current;
  });

  return (
    <group ref={group} renderOrder={999} visible={false}>
      <mesh geometry={unitBox} material={hatch} renderOrder={999} raycast={() => null} />
      <lineSegments geometry={edges} material={edgeMat} renderOrder={1000} raycast={() => null} />
      <lineSegments geometry={ticks} material={tickMat} renderOrder={1001} raycast={() => null} />
    </group>
  );
}

/** World-space bounds of a set of meshes, padded so flat things (frames, treads) still read as a volume. */
export function boundsOf(meshes: THREE.Object3D[], pad = 0.04, minThickness = 0.12) {
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  return padBox(box, pad, minThickness);
}

/** Pad a box, and give flat things (frames, screens) some depth so the hatching reads. */
export function padBox(box: THREE.Box3, pad = 0.04, minThickness = 0.12) {
  box.expandByScalar(pad);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  (["x", "y", "z"] as const).forEach((a) => {
    if (size[a] < minThickness) {
      box.min[a] = c[a] - minThickness / 2;
      box.max[a] = c[a] + minThickness / 2;
    }
  });
  return box;
}
