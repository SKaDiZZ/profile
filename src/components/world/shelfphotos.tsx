import { useEffect, useMemo, useRef, useState } from "react";
import { useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { shelfPhotos } from "../../data/profile";
import { sound } from "../../lib/sound";
import { HoverBox, padBox, type HoverTarget } from "./hover";

/**
 * Photos from the WeOwn years, as prints on the shelf wall: each one stuck on the front of a dark-blue
 * record sleeve, a white border round it, fitted to its own shape (group shots aren't cropped). The
 * sleeves are baked into the loft; their places come from blender/loft.blend (the front sleeve of each
 * set, leaning back 8 degrees). Toned down to sit in the shelf's LED light. Click one to see it in the
 * detail drawer, like the gallery frames.
 */

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
const SLEEVE = 0.31; // the sleeve's face, square
const HALF_THICK = 0.005;
const TILT = THREE.MathUtils.degToRad(8); // leaning back against the shelf's back panel
const PAPER = 0.008; // the print's white border
const MARGIN = 0.016; // blue showing round the print

// three.js coords of each front sleeve's centre, in the order of shelfPhotos, and how crooked the print is
const PLACES: { at: THREE.Vector3Tuple; tilt: number }[] = [
  { at: [-5.345, 1.125, -3.83], tilt: 0.03 }, // eye level, left
  { at: [-1.895, 1.125, -3.83], tilt: -0.025 }, // eye level, right
  { at: [-4.195, 0.325, -3.83], tilt: -0.02 }, // bottom row
  { at: [-4.195, 2.725, -3.83], tilt: 0.02 }, // top row
];

export function ShelfPhotos() {
  const gl = useThree((s) => s.gl);
  const maps = useLoader(THREE.TextureLoader, shelfPhotos.map((p) => `${BASE}images/shelf/${p.src}`));
  const paper = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.58, 0.52), toneMapped: false }), []);
  const photos = useMemo(
    () =>
      maps.map((map) => {
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
        return new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.7, 0.64, 0.56), toneMapped: false });
      }),
    [maps, gl],
  );
  useEffect(() => () => [paper, ...photos].forEach((m) => m.dispose()), [paper, photos]);

  const prints = useRef<(THREE.Group | null)[]>([]);
  const [hover, setHover] = useState<HoverTarget>(null);
  const hovered = useRef(-1);
  const move = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); // only the nearest hit counts
    if (hovered.current === i) return;
    const g = prints.current[i];
    if (!g) return;
    hovered.current = i;
    document.body.style.cursor = "pointer";
    sound.tick();
    setHover({ box: padBox(new THREE.Box3().setFromObject(g), 0.02, 0.06), label: `View · ${shelfPhotos[i].caption}` });
  };
  const leave = () => {
    hovered.current = -1;
    document.body.style.cursor = "";
    setHover(null);
  };
  const click = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    sound.click();
    window.dispatchEvent(new CustomEvent("detail:open", { detail: { kind: "photo", index: i } }));
  };
  useEffect(() => () => void (document.body.style.cursor = ""), []);

  return (
    <>
      {PLACES.map((p, i) => {
        const img = maps[i].image as { width: number; height: number };
        const aspect = img.width / img.height;
        // the photo plus its border fits the sleeve, less a margin of blue
        const room = SLEEVE - 2 * MARGIN - 2 * PAPER;
        const w = aspect >= 1 ? room : room * aspect;
        const h = aspect >= 1 ? room / aspect : room;
        return (
          // on the sleeve's front face, leaning back with it; a print stuck on a little crooked
          <group key={i} position={p.at} rotation={[-TILT, 0, 0]}>
            <group
              ref={(g) => void (prints.current[i] = g)}
              position-z={HALF_THICK + 0.0008}
              rotation-z={p.tilt}
              onPointerMove={move(i)}
              onPointerLeave={leave}
              onClick={click(i)}
            >
              <mesh material={paper}>
                <planeGeometry args={[w + 2 * PAPER, h + 2 * PAPER]} />
              </mesh>
              <mesh position-z={0.0004} material={photos[i]}>
                <planeGeometry args={[w, h]} />
              </mesh>
            </group>
          </group>
        );
      })}
      <HoverBox target={hover} />
    </>
  );
}
