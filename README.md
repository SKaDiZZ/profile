# Samir Kahvedzic: profile

Personal profile site, live at **https://skadizz.github.io/profile/**.

Built with [Astro](https://astro.build) (static output) and a React + Three.js island for the 3D avatar. All content lives in one typed file, `src/data/profile.ts`, sourced from the resume in `src/assets/documents/Samir_Kahvedzic_CV.pdf`.

## Develop

```bash
npm install
npm run dev      # http://localhost:4321/profile/
npm run build    # type-check + static build to dist/
npm run preview
```

## Deploy

```bash
npm run deploy   # builds, then publishes dist/ to the gh-pages branch
```

The site is a GitHub Pages project site, so everything is served under the `/profile` base (`astro.config.mjs`).

## Updating content

- Text, jobs, projects, skills, origin story: `src/data/profile.ts`
- CV download: replace `src/assets/documents/Samir_Kahvedzic_CV.pdf`
- 3D avatar: `public/models/samir.glb` (compressed with `npx @gltf-transform/cli optimize in.glb public/models/samir.glb --compress meshopt --texture-compress webp --texture-size 1024`)
- Design system notes: `DESIGN.md`

## The 3D loft

The loft is modelled, lit and baked in Blender from code, then loaded by `src/components/world/loft.tsx`.

Source assets are not in git. Fetch the Poly Haven ones with `python3 blender/fetch_polyhaven.py`, and put the two
Sketchfab models in `blender/models/` yourself (`workspace.glb`, `beetle.glb`; see the script's docstring).

```bash
blender -b -P blender/build_loft.py -- --preview      # build the scene, render previews to blender/out/
blender -b blender/loft.blend -P blender/bake_export.py -- --samples 384   # GPU bake + export
npx @gltf-transform/cli optimize public/models/loft.raw.glb public/models/loft.glb \
  --compress meshopt --texture-compress webp --texture-size 4096 \
  --join false --flatten false --instance false --palette false --simplify false --prune false
rm public/models/loft.raw.glb
node scripts/ktx-bakes.mjs   # bakes -> public/models/bake_*.ktx2 (4096 + 2048 px); takes them out of loft.glb
```

The baked lighting ships as KTX2 (Basis ETC1S), not inside the GLB: it stays compressed on the GPU (~67 MB for
the three atlases instead of ~270 MB as RGBA) and brings its own mipmaps. Phones and low-memory devices load the
2048 px set. `scripts/ktx-bakes.mjs` needs `basisu` (`pacman -S basis-universal`); the transcoder in
`public/basis/` is copied from `node_modules/three/examples/jsm/libs/basis/`: copy it again after upgrading three.

The avatar's gestures (wave, look around, stretch, check watch, groove) and the clips for his errands round the
loft (walk, sit down, sit, stand up, bent over the desk) are hand-keyed on its rig by
`blender/animate_avatar.py`, from the original Avaturn export at `blender/models/samir_avatar.glb`
(`git show 44c5034:public/models/samir_avatar.glb > blender/models/samir_avatar.glb`):

```bash
blender -b -P blender/animate_avatar.py -- --preview   # bakes the clips, renders previews to blender/out/anim/
npx @gltf-transform/cli optimize public/models/samir.raw.glb public/models/samir.glb --compress meshopt --texture-compress webp --texture-size 1024
rm public/models/samir.raw.glb
```

The desk monitor loops a 40 s time-lapse of the speed-coding video (`public/video/brick-breaker.*`);
clicking it zooms in and plays the full video from YouTube. To remake the loop from a source file:

```bash
VF="setpts=PTS/23.75,fps=20,scale=640:360:flags=lanczos"   # 15:50 -> 40 s
ffmpeg -i src.mp4 -an -vf "$VF" -c:v libvpx-vp9 -crf 42 -b:v 0 public/video/brick-breaker.webm
ffmpeg -i src.mp4 -an -vf "$VF" -c:v libx264 -crf 30 -pix_fmt yuv420p -movflags +faststart public/video/brick-breaker.mp4
```

While the loft loads, its outline traces itself in, then the scene pixels in over it
(`src/components/world/reveal.tsx`). The outline is the loft's feature edges, rebuilt after every loft export:

```bash
node scripts/make-lines.mjs   # public/models/loft.glb -> public/models/loft-lines.bin (~230 KB)
```

Object names are the contract with the site: `PRJ_*` shelf objects and `PIC_*` gallery frames are clickable,
`STEP_*` light up per career role, `GLOW_*` get bloom, `SCREEN_*` show live code, `ANCHOR_*` place live content,
`CAM_n`/`LOOK_n` are the camera stops.

Assets: `blender/models/workspace.glb` ("Computer Workspace Pack" by Manix3D) and `blender/models/beetle.glb`
("Stylized Car" by Split Studios), both Sketchfab Standard license, used inside the scene only; furniture, plants,
lamps (`python3 blender/fetch_polyhaven.py`) and textures from Poly Haven (CC0).

Credits: window photo
"Sarajevo from Bijela Tabija" by Julian Nyča (CC BY-SA 3.0); ambient "Flashlight" by kjartan_abel (CC BY 4.0).
