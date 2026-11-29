import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";
import { radialTexture } from "./util";

/**
 * The jukebox's neon, driven by the music: outer arch pumps with the bass and kicks on beats,
 * inner arch follows the mids, side tubes flicker with the highs, and a bright band chases
 * round the arch and up the sides, faster when the music is busier. A warm spill on the floor
 * and the brick behind breathes with the bass. Idle: a slow breath. Reduced motion: steady.
 */

const vert = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const frag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uBand;
  uniform float uPhase;
  uniform float uMode;   // 0 = arch (param by angle), 1 = vertical tube (param by height)
  uniform vec2 uCenter;  // arch centre (x, y)
  uniform vec2 uRange;   // vertical tube y range
  varying vec3 vWorld;
  void main() {
    float t;
    if (uMode < 0.5) {
      vec2 d = vWorld.xy - uCenter;
      t = atan(d.y, d.x) / 3.14159265; // 0 at the right end of the arch, 1 at the left
    } else {
      t = clamp((vWorld.y - uRange.x) / (uRange.y - uRange.x), 0.0, 1.0);
    }
    float d = abs(fract(t - uPhase + 0.5) - 0.5);
    float band = smoothstep(0.14, 0.0, d);
    gl_FragColor = vec4(uColor * (uIntensity + band * uBand), 1.0);
  }
`;

type Tube = { mat: THREE.ShaderMaterial; role: "bass" | "mid" | "high" };

export function JukeboxLights({ tubes, box }: { tubes: THREE.Mesh[]; box: THREE.Box3 | null }) {
  const spill = useMemo(() => radialTexture("rgba(255,140,80,0.9)", "rgba(255,90,40,0.35)"), []);
  const floorMat = useRef<THREE.MeshBasicMaterial>(null);
  const wallMat = useRef<THREE.MeshBasicMaterial>(null);
  const smooth = useRef({ bass: 0, mid: 0, high: 0, level: 0, beat: 0, phase: 0, sidePhase: 0, bassAvg: 0, bassDyn: 0 });

  // swap the tubes onto the reactive shader once
  const prepared = useMemo<Tube[]>(() => {
    return tubes.map((m) => {
      const base = (m.material as THREE.MeshBasicMaterial).color.clone();
      const bb = new THREE.Box3().setFromObject(m);
      const c = bb.getCenter(new THREE.Vector3());
      const arch = m.name === "GLOW_juke_0" || m.name === "GLOW_juke_1";
      const mat = new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        toneMapped: false,
        uniforms: {
          uColor: { value: base.multiplyScalar(0.2) }, // headroom: peaks and the chase band must not clip
          uIntensity: { value: 1 },
          uBand: { value: 0 },
          uPhase: { value: 0 },
          uMode: { value: arch ? 0 : 1 },
          uCenter: { value: new THREE.Vector2(c.x, bb.min.y) },
          uRange: { value: new THREE.Vector2(bb.min.y, bb.max.y) },
        },
      });
      m.material = mat;
      const role = m.name === "GLOW_juke_0" ? "bass" : m.name === "GLOW_juke_1" ? "mid" : "high";
      return { mat, role };
    });
  }, [tubes]);

  useEffect(() => () => prepared.forEach((t) => t.mat.dispose()), [prepared]);

  useFrame(({ clock }, dt) => {
    const s = stage();
    const st = smooth.current;
    const b = sound.bands();
    const k = Math.min(1, dt * 18); // fast attack, so beats read as hits
    st.bass += (b.bass - st.bass) * k;
    st.mid += (b.mid - st.mid) * k;
    st.high += (b.high - st.high) * k;
    st.level += (b.level - st.level) * Math.min(1, dt * 6);
    st.beat = b.beat;
    // bass relative to its own recent average: steady bass lines don't pin the lights at full
    st.bassAvg += (b.bass - st.bassAvg) * Math.min(1, dt * 1.5);
    st.bassDyn += (Math.min(1, Math.max(0, (b.bass - st.bassAvg) * 4 + 0.35)) - st.bassDyn) * k;
    const playing = sound.enabled && b.level > 0.001;
    const breath = 0.08 * Math.sin(clock.elapsedTime * 1.4);
    const speed = playing ? 0.14 + st.level * 0.9 : 0.05;
    if (!s.reduced) {
      st.phase = (st.phase + dt * speed) % 1;
      st.sidePhase = (st.sidePhase + dt * speed * 1.3) % 1;
    }

    for (const t of prepared) {
      const u = t.mat.uniforms;
      let intensity: number;
      let band: number;
      if (s.reduced) {
        intensity = 1.6;
        band = 0;
      } else if (!playing) {
        intensity = 1.35 + breath;
        band = 0.35;
      } else if (t.role === "bass") {
        intensity = 0.75 + st.bassDyn * 1.2 + st.beat * 3.0;
        band = 1.0 + st.level * 2.4;
      } else if (t.role === "mid") {
        intensity = 0.65 + st.mid * 1.5;
        band = 0.9 + st.level * 2.0;
      } else {
        intensity = 0.55 + st.high * 2.2 + st.beat * 0.6;
        band = 0.8 + st.high * 2.0;
      }
      u.uIntensity.value = intensity;
      u.uBand.value = band;
      u.uPhase.value = t.role === "high" ? st.sidePhase : st.phase;
    }

    const glow = s.reduced ? 0.3 : playing ? 0.14 + st.bassDyn * 0.35 + st.beat * 0.35 : 0.2 + breath * 0.4;
    if (floorMat.current) floorMat.current.opacity = glow;
    if (wallMat.current) wallMat.current.opacity = glow * 0.85;
  });

  if (!box) return null;
  const c = box.getCenter(new THREE.Vector3());
  return (
    <group>
      {/* warm spill on the floor in front */}
      <mesh rotation-x={-Math.PI / 2} position={[c.x, 0.014, box.max.z + 0.5]} raycast={() => null}>
        <planeGeometry args={[1.9, 1.5]} />
        <meshBasicMaterial ref={floorMat} map={spill} transparent opacity={0.2} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {/* and on the brick behind it */}
      <mesh position={[c.x, 1.0, box.min.z - 0.11]} raycast={() => null}>
        <planeGeometry args={[2.1, 2.3]} />
        <meshBasicMaterial ref={wallMat} map={spill} transparent opacity={0.17} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
    </group>
  );
}
