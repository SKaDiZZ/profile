---
name: Samir Kahvedzic, Profile
description: One dark 3D world the camera flies through; hairline-boxed panels of white grotesk and mono labels, lit by a single signal orange.
colors:
  night: "#000000"
  paper-white: "#f2f2f2"
  ash: "#8a8a8a"
  bone: "#cfcfcf"
  smoke: "#bdbdbd"
  hairline: "#262626"
  hairline-strong: "#3a3a3a"
  chip-ground: "#161616"
  hover-wash: "#0d0d0d"
  panel-veil: "rgb(0 0 0 / 0.93)"
  hud-veil: "rgb(0 0 0 / 0.6)"
  signal-orange: "#ff4d1a"
typography:
  display:
    # the name only: Archivo, black weight at 112% width, stacked, lowercase
    fontFamily: "Archivo Variable, Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3.6rem, 1.2rem + 6.6vw, 6.75rem)"
    fontWeight: 850
    lineHeight: 0.88
    letterSpacing: "-0.055em"
  headline:
    fontFamily: "Geist Variable, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.4rem, 1.6rem + 3.4vw, 4.8rem)"
    fontWeight: 500
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  numeral:
    fontFamily: "Geist Variable, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.6rem, 1.3rem + 1.4vw, 2.6rem)"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.04em"
    fontFeature: "tnum"
  title:
    fontFamily: "Geist Variable, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.2rem, 1.1rem + 0.5vw, 1.5rem)"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  lead:
    fontFamily: "Geist Variable, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.2rem, 1.1rem + 0.5vw, 1.5rem)"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Geist Variable, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1rem, 0.97rem + 0.15vw, 1.0625rem)"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "-0.006em"
  label:
    fontFamily: "Geist Mono Variable, Geist Mono, ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 450
    letterSpacing: "0.04em"
    fontFeature: "tnum"
  label-control:
    fontFamily: "Geist Mono Variable, Geist Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    letterSpacing: "0.04em"
  label-chip:
    fontFamily: "Geist Mono Variable, Geist Mono, ui-monospace, monospace"
    fontSize: "0.65rem"
    fontWeight: 400
    letterSpacing: "0.03em"
rounded:
  none: "0px"
spacing:
  chip-gap: "4px"
  tick-gap: "8px"
  action-gap: "10px"
  cell: "14px"
  cell-roomy: "16px"
  panel-gap: "22px"
  section-gap: "24px"
  bar: "48px"
  gutter: "clamp(16px, 2.2vw, 32px)"
  panel: "clamp(20px, 2.6vw, 40px)"
components:
  button-primary:
    backgroundColor: "{colors.signal-orange}"
    textColor: "{colors.night}"
    typography: "{typography.label-control}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.night}"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.paper-white}"
    typography: "{typography.label-control}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.night}"
  chip:
    backgroundColor: "{colors.chip-ground}"
    textColor: "{colors.smoke}"
    typography: "{typography.label-chip}"
    rounded: "{rounded.none}"
    padding: "0 7px"
    height: "22px"
  panel:
    backgroundColor: "{colors.panel-veil}"
    textColor: "{colors.paper-white}"
    rounded: "{rounded.none}"
    padding: "{spacing.panel}"
  top-bar:
    backgroundColor: "{colors.night}"
    textColor: "{colors.paper-white}"
    padding: "0 {spacing.gutter}"
    height: "{spacing.bar}"
  hud:
    backgroundColor: "{colors.hud-veil}"
    textColor: "{colors.paper-white}"
    typography: "{typography.label}"
    padding: "6px 10px"
  row-link:
    backgroundColor: "transparent"
    textColor: "{colors.paper-white}"
    size: "32px"
  row-link-hover:
    backgroundColor: "{colors.signal-orange}"
    textColor: "{colors.night}"
  grid-cell:
    backgroundColor: "transparent"
    padding: "{spacing.cell}"
  grid-cell-hover:
    backgroundColor: "{colors.signal-orange}"
    textColor: "{colors.night}"
---

# Design System: Samir Kahvedzic, Profile

## Overview

**Creative North Star: "Night Shift"**

The site is one continuous dark 3D world, lit like a night shoot, and the interface is the crew's slate laid over it. Black fog, one warm key light, an orange rim, a specular floor; above that, square hairline-ruled panels of near-black glass carrying tight white Geist and small uppercase Geist Mono. Scroll does not move a page so much as fly a camera between five stations, each one a working demonstration (a studio, a splat reconstruction, a seven-node core, a 1998 CRT, night Sarajevo).

Density is editorial-sparse at the top and log-dense inside panels: huge tight display type for the name and section heads, then ruled rows, cells and chips read like a production sheet. Every block is boxed by hairlines; nothing is rounded, nothing floats on a shadow. Depth belongs to the 3D world, not to the DOM.

Colour is almost absent. One signal orange marks what is live, active, hovered or important, and in the scene it is the only light allowed to bloom alongside warm white. Motion is camera motion first; interface motion is short, eased and mechanical (fills that rise, underlines that draw, readouts that scramble). Sound is synthesized and strictly opt-in.

**Key Characteristics:**
- Pure black ground, white grotesk, grey secondary, one signal orange.
- 1px hairline rules box every block; cells share collapsed borders.
- Zero radius in the interface layer.
- Geist for anything read; Geist Mono uppercase for metadata, coordinates and controls.
- Scroll drives a damped camera along one world; stations mount only when near.
- Only HDR materials cross the bloom threshold.
- WebAudio drone, whoosh, ticks and clicks; nothing sounds until the visitor chooses.

## Colors

A night palette: black, a ladder of greys for text and rules, and a single hot orange used as a signal, never as a fill colour for surfaces.

### Primary
- **Signal Orange** (`signal-orange`): the live dot in the top bar, the active nav link, the active station number in the HUD and bar, the preloader `%` and progress fill, the role line under a project title, tick marks in lists, reference emails, hover state for row names, job companies and timeline years, the primary button and the hover fill of square link cells. Also selection highlight and the 2px focus outline. In the scene it is the rim light, the core, the camera-rig LEDs, the career edges and the city beacon.

### Neutral
- **Night** (`night`): page ground, scene background and fog colour, top bar, preloader, and the ink on every orange or white fill.
- **Paper White** (`paper-white`): primary text, outline-button text, the rising hover fill of buttons.
- **Ash** (`ash`): secondary text and all mono metadata (counts, dates, coordinates, captions). About 6:1 on Night.
- **Bone** (`bone`): long-form prose and list items inside panels, a step softer than Paper White.
- **Smoke** (`smoke`): hero pitch and chip text.
- **Hairline** (`hairline`): every rule: panel borders, head-row underlines, row dividers, collapsed grid-cell borders, the top bar's bottom edge, the preloader track; also the studio floor grid's major lines.
- **Hairline Strong** (`hairline-strong`): interactive edges (outline button border, row-link square) and the scrollbar thumb.
- **Chip Ground** (`chip-ground`): chip fill.
- **Hover Wash** (`hover-wash`): the faint lift behind a hovered row or timeline cell.
- **Panel Veil** (`panel-veil`) and **HUD Veil** (`hud-veil`): translucent black so the world reads faintly through text surfaces; panels stay nearly opaque for legibility, the HUD is lighter because it carries only a readout.

### Named Rules
**The Signal Rule.** Orange means live, active, hovered or key. It never fills a panel, never tints a background and never appears as a second accent's partner; anything set on orange is Night (#000).

**The Grey Ladder Rule.** Text steps down Paper White, Bone, Smoke, Ash; nothing dimmer than Ash carries text.

## Typography

**Name Font:** Archivo Variable, black weight at 112% width (with Geist as fallback), for the name only
**Display Font:** Geist Variable (with Geist, ui-sans-serif, system-ui)
**Body Font:** Geist Variable (same family)
**Label/Mono Font:** Geist Mono Variable (with Geist Mono, ui-monospace)

**Character:** One neutral grotesk set tight and large does all the talking; its mono sibling, tiny and uppercase, does all the labelling, like a slate's printed fields against handwriting. The one exception is the name: a heavy, slightly expanded grotesk, stacked and set lowercase, so the person reads apart from the interface like a wordmark.

### Hierarchy
- **Name** (Archivo 850 at 112% width, clamp 3.6rem to 6.75rem, 0.88, -0.055em): the name in the first viewport, always stacked on two lines, lowercase (by CSS; the text keeps its capitals). Nowhere else.
- **Display** (500, step 4, 0.92, -0.05em): the contact headline. Balanced wrap.
- **Headline** (500, step 3, 0.98, -0.035em): one per panel, the section head.
- **Numeral** (500, step 2, 1, -0.04em, tabular): timeline years. The preloader counter is the same voice at stage scale (clamp 5rem to 16rem, -0.06em, 0.85) with an orange `%`.
- **Title** (500, step 1, 1.15, -0.02em): sub-heads, project row names, job companies, reference names, hero role line.
- **Lead** (400, step 1, 1.35, -0.015em): a panel's opening sentence.
- **Body** (400, step 0, 1.55, -0.006em): prose, pretty wrap, pitch capped at 52ch, row descriptions at 70ch and 0.92rem.
- **Label** (450, 11px, 0.04em, uppercase, tabular): metadata, counts, dates, coordinates, captions, nav, HUD, footer.
- **Label Control** (12px, 0.04em, uppercase): button text and the orange role line.
- **Label Chip** (10.4px, 0.03em, uppercase): chips only.

### Named Rules
**The Mono-for-Machine Rule.** If it is a fact a machine could print (a date, a count, a coordinate, a station index, a control), it is Geist Mono uppercase. If it is read as a sentence, it is Geist.

**The Tight Display Rule.** Headings are weight 500 with negative tracking that grows with size (-0.02em at title, -0.035em at headline, -0.05em at display). Never bold, never positive tracking above body size.

## Layout

A fixed full-bleed WebGL canvas sits under everything; the DOM is a column of full-viewport sections scrolled over it, each carrying one or two panels. Panels hug the left of the viewport so the subject in the scene stays clear on the right (left column 560px max, wide column 760px max; Toolkit and Contact span full width).

- **Section frame:** min-height 100vh, padding top bar + 24px, sides `gutter`, gap 24px. Hero anchors bottom-left (100svh); Reconstruction starts high with an 18vh gap so the splat figure shows between panels; References and Contact anchor low (40vh and 30vh top padding) to leave the city skyline in view.
- **Panel interior:** padding `panel`, gap 22px. Head rows: headline left, mono count right, 18px under, hairline below.
- **Grid cells:** collapsed hairline grids (top/left on the container, right/bottom on each cell). Toolkit 5 columns, Timeline 3, References 2, Socials 6, Facts 2.
- **Rows:** five-column ruled rows (name, client, tags, year, 32px link square), 14px vertical, hairline beneath.
- **Rhythm:** 4px chip gaps, 8px ticks, 10px actions, 14 to 16px cell padding, 22 to 24px block gaps.

**Responsive:**
- **≤1100px:** Toolkit 3 columns, Socials 3.
- **≤860px:** top bar drops nav and clock; the station readout `NN/05 NAME` moves into the bar; the floating HUD hides.
- **≤760px:** every section pushes its panel to the bottom (58 to 60vh top padding) so the scene owns the upper half; panel padding 18px; rows collapse to name + link with tags beneath and client/year hidden; grids to 2 columns; Facts to 1. The 3D world switches to its mobile tier at the same width.
- **≤520px:** bar shows first name only; "Sound" word visually hidden, state kept.
- **≤440px:** Toolkit, Timeline and References to 1 column.
- **Portrait viewports (3D):** the camera re-aims at each station's subject, pulls back 1.4 units and lifts the subject 0.6 above the text panel.

## Elevation & Depth

The interface is flat: no box-shadows, no stacked cards. Separation comes from hairlines and from translucency over the world (Panel Veil, HUD Veil). All real depth lives in the 3D scene: fog, a reflective floor, practical lights and bloom.

**Scene grammar.**
- **Stations:** five, laid along -z at about 30 units apart: Studio (0), Reconstruction (-30), Core (-60), Origin CRT (-90), Sarajevo (-131). Eight camera keyframes map one-to-one to the eight page sections (station map 0,0,1,2,2,3,4,4); the station gets a second keyframe where a section needs a new angle (studio side, core from above, city wide).
- **Camera:** fov 40, far 140. Scroll sets a continuous key; the camera holds on a station for most of its section and flies during the last 60% of a viewport, smoothstepped between keys and damped at 3.2/s. Pointer parallax adds ±0.28 x and ±0.16 y.
- **Fog:** black linear fog 6 to 24 for the rooms; between keys 5.2 and 6 it opens to 12 to 54 so the city reads at distance.
- **Light per station:** one warm key (spot, #ffe2c8 or #fff1e0), one orange practical, a faint cool fill or hemisphere. The studio adds an additive light-pool decal under the subject.
- **Floors:** near-black, metallic, with a floor grid in hairline tones. The studio floor is a blurred mirror on desktop, a plain metallic plane on mobile.
- **Post:** mipmap Bloom (threshold 1, smoothing 0.2, intensity 1.1, 0.8 on mobile, radius 0.75), film Noise 0.35, Vignette (offset 0.32, darkness 0.75).

### Named Rules
**The Bloom Gate Rule.** Bloom threshold is 1.0, so only HDR, non-tone-mapped materials glow: orange ×6 for hot points (core, LEDs, beacon), orange ×2.2 for edges, warm white ×3.2 for light bars, and the CRT phosphor at ×1.5. Everything else, orange lights included, stays under the threshold. Never raise a material above 1.0 to make it "pop"; promote it into the glow vocabulary or leave it dark.

**The Near Rule.** Each station is mounted visible only inside its key window (Studio -1 to 2.1, Reconstruction 0.9 to 3.4, Core 2.1 to 5.4, CRT 4.1 to 6.6, City 5.0 onward). The fog hides the cut; the GPU only draws what the camera can reach.

**The Flat Interface Rule.** No shadow on any DOM surface. The live dot's expanding ring is a signal, not elevation.

## Shapes

Square everywhere in the interface: buttons, chips, panels, cells, link squares, the HUD and the preloader track have no radius. Borders are always 1px. The only circle is the 7px live dot. Icons are single-stroke SVG on a 24px grid (1.75 stroke, 1.5 on the large email arrow), drawn at 12 to 14px. Toggles are drawn from hairlines (the `+` that rotates to `−`, four 2px equalizer bars). In the 3D world, objects may carry a small manufactured bevel (rounded boxes at 0.01 to 0.04 radius for the CRT and node cards); that is material realism, not interface language.

### Named Rules
**The Square Corner Rule.** Interface radius is 0. If something looks like it needs rounding, it needs a hairline instead.

## Components

### Buttons
Hard-edged mono slates with a fill that rises.
- **Shape:** square (0), 1px border, min-height 44px (30px in the top bar), padding 0 16px, 18px gap to a trailing 14px stroke icon.
- **Primary:** Signal Orange fill and border, Night text. Used for the one main action per context (Email me, Download CV at contact, Enter with sound, skip link).
- **Outline:** transparent with Hairline Strong border and Paper White text.
- **Hover (hover-capable pointers only):** a Paper White fill scales up from the bottom (320ms), text turns Night, border turns Paper White (240ms). Active presses 1px down. Disabled at 35% opacity with a progress cursor.
- **Focus:** global 2px orange outline, 3px offset.

### Inline links
Text links draw a 1px currentColor underline from the left on hover (320ms). Reference emails sit in orange mono, case preserved.

### Chips
- **Style:** Chip Ground fill, Smoke text, Label Chip type, 22px tall, 7px padding, square, no border, 4px apart.
- **State:** static tags only; no selected state exists.

### Panels / Containers
- **Corner Style:** square.
- **Background:** Panel Veil over the world.
- **Shadow Strategy:** none (see Elevation).
- **Border:** 1px Hairline.
- **Internal Padding:** `panel` (18px under 760px), 22px gap.

### Grid cells and rows
- **Grid cells:** collapsed hairline grids, 14 to 16px padding. Timeline cells lift to Hover Wash on hover, the year turns orange and the grayscale photo regains colour (400ms). Social cells fill Signal Orange with Night text on hover.
- **Rows:** ruled list rows; on hover the row takes Hover Wash, indents 10px (300ms) and the name turns orange. The 32px link square fills orange on hover.
- **Jobs:** native disclosure rows (first open), company in Title, role/type/place in Ash, mono dates, a hairline `+` that rotates to `−`. Hover or focus turns the company orange and lights its node in the Core.
- **Ticks:** list items marked by an 8px × 1px orange rule.

### Navigation (top bar)
- **Style:** fixed 48px Night bar, hairline bottom, three-column grid. Left: live dot + name (600, -0.02em). Centre: mono section links with draw-in underlines; the current one is orange. Right: Sarajevo clock (mono, Ash), Sound toggle, compact Contact button.
- **Sound toggle:** four 2px Ash bars; when on they turn orange and animate as an equalizer; label reads Sound on/off and `aria-pressed` tracks it.
- **Mobile:** see Layout; the station readout replaces nav.

### HUD
A fixed bottom-right mono readout: orange station number `NN`/05, the station name and coordinates in Ash, in a HUD Veil box with a hairline border. Hidden in the hero (fades in past key 0.55, 400ms) and below 860px. The station name scrambles through random glyphs over 14 frames on change.

### Preloader
A full-screen Night slate: name and year in mono at the top, a huge tabular counter with an orange `%`, a 1px Hairline track filling orange, and two equal buttons, Enter with sound (primary) and Enter silently (outline), each at least 220px. Buttons unlock when the world reports ready or after 9s at the latest. On entry the slate wipes upward via clip-path (900ms) and the page unlocks.

### The World (signature)
The 3D canvas is decoration for assistive tech (`aria-hidden`) and every fact it shows is also in the DOM. Stations are demonstrations, not wallpaper: the avatar turns toward the pointer; the splat cloud gathers from orange haze into the textured figure as the camera arrives and repels from the cursor; seven node cards orbit one glowing core, one per career role, lit on hover of the matching job; the CRT types the QBasic program with key sounds while the camera is near; the city's windows flicker with a pulsing beacon. If WebGL is missing or the scene throws, a mono status line says so and the page works without it. Mobile tier (<760px): DPR cap 1.5 (1.75 desktop), no MSAA, no mirror floor, 11k splats instead of 26k.

### Sound
Fully synthesized WebAudio, no files. A four-oscillator drone through a breathing low-pass with an airy noise bed retunes per station (roots A1, C2, D2, F1, E1, cutoffs 420 to 900Hz, 1.2s glide); a band-passed noise whoosh plays on each station change; a 25ms 2.4kHz tick on hover of interactive items, rows and timeline cells; a 80ms falling triangle click on press; square-wave key blips for the CRT. Master fades in over about 0.6s and out over 0.15s; the choice persists in localStorage.

**The Opt-In Sound Rule.** Nothing makes sound until the visitor presses Enter with sound or the Sound toggle. Silence is always one click away and always labelled.

### Motion and reduced motion
One easing, `cubic-bezier(0.16, 1, 0.3, 1)`, for every interface transition; 200 to 400ms for state, 900ms for the preloader wipe. Under `prefers-reduced-motion`: the camera cuts to each key instead of flying (no damping) and parallax stops; the avatar idle is paused; splat drift, core rotation, pulses, city flicker and beacon freeze; the CRT shows its finished HELLO WORLD screen; HUD scramble is skipped; CSS transitions and animations collapse to 1ms.

**The Cut Rule.** Reduced motion replaces travel with arrival: every station is still reached, just without the flight.

## Do's and Don'ts

### Do:
- **Do** box every block with a 1px Hairline rule and build grids as collapsed hairline cells.
- **Do** keep interface radius at 0 and the live dot as the only circle.
- **Do** spend Signal Orange only on live, active, hovered or key elements, and set Night text on it.
- **Do** set metadata, dates, counts, coordinates and controls in Geist Mono 11 to 12px uppercase; set everything read as prose in Geist.
- **Do** make a new glow by using the HDR glow vocabulary (orange ×6, orange ×2.2, warm white ×3.2) with tone mapping off; keep everything else under the bloom threshold.
- **Do** wrap each new station in a Near window and give it one warm key, one orange practical and black fog.
- **Do** gate hover effects behind hover-capable pointers and give every hover a keyboard-focus equivalent where it carries meaning (job rows light nodes on focus too).
- **Do** keep every fact shown in the 3D world also present in the DOM.

### Don't:
- **Don't** put box-shadows or rounded corners on interface surfaces.
- **Don't** introduce a second interface accent colour; cool and green tones exist only as diegetic light in the scene (fill lights, CRT blue, power LED) and never bloom.
- **Don't** set text dimmer than Ash (#8a8a8a) on Night.
- **Don't** bold headings or track them positively; weight 500 with negative tracking is the voice.
- **Don't** play any sound before the visitor's explicit choice.
- **Don't** let a station render outside its Near window or let fog be anything but black.
