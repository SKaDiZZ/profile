# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Astro (static output) with a React island for the 3D avatar (Three.js via @react-three/fiber). Deployed to GitHub Pages at the project path `https://skadizz.github.io/profile/` (custom domain samirkahvedzic.dev has expired). Migrating away from the previous Vite + React SPA.

## Users

Equal weight on two audiences:
- **Hiring managers / CTOs** evaluating a senior engineer: want proof of impact, ownership and leadership, fast.
- **Prospective clients** (companies, agencies) who might commission web or 3D web work: want to see what was delivered and how to get in touch.

Both arrive from a link (LinkedIn, GitHub, resume, a message) and usually skim on a laptop or phone for under a minute before deciding whether to dig in or reach out.

## Product Purpose

Personal profile of Samir Kahvedzic, Senior Software Developer (Frontend & 3D Web), Sarajevo. It should make a visitor remember him, trust him, and contact him or download the CV. Success = visitor understands who he is and what he has shipped within 30 seconds, and can reach him in one click.

## Positioning

**Product builder and lead.** Takes products from idea to production: led a team of 5 to build and launch Obsphera.ai (photo/video → web 3D via Gaussian splatting) in 6 months; today builds configurable Angular insurance apps serving 7 clients from one codebase. The rare mix of enterprise-grade frontend (Angular, React, Nx monorepos, fintech) and real-time 3D (Three.js, splatting, Blender, Pixel Streaming) is the supporting evidence. A long self-taught arc (first program in QBasic 1998, building for the web since 2004) is the human story behind it.

## Operating Context

Single static page plus a downloadable CV PDF. Visitors scan, maybe open a project link, download the CV, or email. No forms or backend.

## Capabilities and Constraints

- All factual content comes from the resume at `src/assets/documents/Samir_Kahvedzic_CV.pdf` (copied from the user's latest resume, 2026). Dates and claims must match it.
- References (5 people, with contact emails) are published with the user's stated permission.
- Do **not** state availability for hire/freelance; just provide contact options.
- Origin story stays (QBasic 1998, Pascal competitions 2001–2003, first web page 2004, akirapowered.com 2005–2012, university 2010, married 2013, became a father 2014, virtuooza.com tutorials) and should be presented better than a flat timeline.
- GitHub Pages project-path hosting: all asset URLs must respect the `/profile/` base.
- 3D avatar (`public/models/samir_avatar.glb`, ~4.2 MB, Avaturn rig with "IdleV4.2(maya_head)" animation) must be compressed and lazy-loaded; never block first paint.

## Brand Commitments

- Name: Samir Kahvedzic. Handle: SKaDiZZ.
- Links: github.com/SKaDiZZ, linkedin.com/in/samir-kahvedzic-96265594, codepen.io/SKaDiZZ, npmjs.com/~skadizz, x.com/SKaDiZZ, deviantart.com/samirkahvedzic, email akirapowered@gmail.com, phone +387 66 800 701.
- Voice: direct, confident, specific, first person; numbers over adjectives.
- Visual direction pinned by the user (2026-11-29): a dark, cinematic, interactive 3D experience in the genre of basement.studio (black ground, white grotesk, small mono labels, hairline grid, one signal-orange accent), with 3D scenes that switch as you scroll, sound, and interactions. It must be original, never a copy of that studio's site or assets. The earlier city-pop/airbrush direction was rejected ("looks like a GTA game").

## Evidence on Hand

- Resume (experience, skills, education, languages, references): `src/assets/documents/Samir_Kahvedzic_CV.pdf`.
- 3D avatar: `public/models/samir_avatar.glb`.
- Personal photos for the origin story: `src/assets/images/{qhello,pascal,cetvrtagim,ffs,samiriadela,baby,sarajevo,samirikerim,samke,profile}.png`.
- Speed-coding video: youtube.com/embed/N8jMzuNdSew, thumbnail `src/assets/images/speed-coding.png`.
- Project URLs from previous site (Roarington, Definity, WeOwn apps, Findustrial).
- No testimonials, no screenshots of products, no metrics beyond those in the resume. Do not invent any.

## Product Principles

1. Outcomes before tools: lead with what was shipped and its impact, then the stack.
2. Every claim traceable to the resume.
3. The site itself is proof of craft: fast, accessible, with 3D used deliberately, not as wallpaper.
4. Personal, not generic: the long self-taught arc and Sarajevo roots make it his, not a template.

## Accessibility & Inclusion

WCAG 2.2 AA. Respect `prefers-reduced-motion` (3D idle animation and any reveal motion must have a static fallback). Fully keyboard navigable.
