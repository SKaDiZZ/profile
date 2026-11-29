// Single source of truth for the profile. Every fact here comes from
// "Samir Kahvedzic - Resume.pdf" (src/assets/documents/Samir_Kahvedzic_CV.pdf).

export const person = {
  name: "Samir Kahvedzic",
  first: "Samir",
  last: "Kahvedzic",
  handle: "SKaDiZZ",
  title: "Senior Software Developer",
  focus: "Frontend & 3D Web",
  titleBs: "Senior softverski developer · Frontend i 3D web",
  location: "Sarajevo, Bosnia and Herzegovina",
  locationShort: "Sarajevo, BiH",
  email: "akirapowered@gmail.com",
  phone: "+387 66 800 701",
  phoneHref: "tel:+38766800701",
  url: "https://skadizz.github.io/profile/",
  current: { company: "Toni Digital", since: "Nov 2025" },
  pitch:
    "I take products from idea to production. I led a team of five to launch Obsphera.ai in six months, and today I build insurance apps that serve 7 clients from one codebase.",
  summary: [
    "Senior Software Developer with 18 years of experience building web applications, from digital insurance and fintech platforms to immersive 3D experiences. At Toni Digital I build configurable Angular insurance applications for 7 clients in an Nx and pnpm monorepo on Azure.",
    "Deep expertise in TypeScript, Angular and React, plus hands-on Node.js, Hono, Cloudflare, Python and AWS. I mentor junior developers and share what I know through technical writing and open source.",
  ],
};

export type Link = { label: string; href: string; handle: string };

export const links: Link[] = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/samir-kahvedzic-96265594", handle: "samir-kahvedzic" },
  { label: "GitHub", href: "https://github.com/SKaDiZZ", handle: "SKaDiZZ" },
  { label: "CodePen", href: "https://codepen.io/SKaDiZZ", handle: "SKaDiZZ" },
  { label: "npm", href: "https://www.npmjs.com/~skadizz", handle: "~skadizz" },
  { label: "X", href: "https://x.com/SKaDiZZ", handle: "@SKaDiZZ" },
  { label: "DeviantArt", href: "https://www.deviantart.com/samirkahvedzic", handle: "samirkahvedzic" },
];

export type Job = {
  id: string;
  role: string;
  company: string;
  place: string;
  type: string;
  start: string;
  end: string;
  startISO: string;
  points: string[];
};

export const experience: Job[] = [
  {
    id: "toni",
    role: "Senior Software Developer",
    company: "Toni Digital",
    place: "Sarajevo (hybrid)",
    type: "Full-time",
    start: "Nov 2025",
    end: "Present",
    startISO: "2025-11",
    points: [
      "Build configurable Angular frontends for digital insurance products, serving 7 clients from one shared codebase through configuration.",
      "Develop and maintain a pnpm monorepo managed with Nx, with shared libraries, consistent tooling and incremental builds across all client applications.",
      "Deploy and run applications on Microsoft Azure.",
      "Integrate frontends with insurance back-office systems and third-party APIs for pricing, policies and payments.",
      "Use AI coding agents (Claude, Cursor, Gemini in Antigravity) to speed up feature development, refactoring and code review.",
      "Review code and help set frontend standards for the team.",
    ],
  },
  {
    id: "ovrlay",
    role: "Senior Frontend Engineer",
    company: "OVRLAY Labs d.o.o.",
    place: "Sarajevo",
    type: "Full-time",
    start: "Dec 2023",
    end: "Oct 2025",
    startISO: "2023-12",
    points: [
      "Led a team of 5 developers to build and launch Obsphera.ai in 6 months: a service that turns photos and videos into web-optimized 3D models using Gaussian splatting (React, Next.js, Three.js, AI integrations).",
      "Processed 100+ 3D models for a growing user base, including automotive brands such as BMW and Mercedes-Benz.",
      "Built the Gaussian splatting pipeline backend with Node.js, Express, Python and AWS SageMaker, producing a model in about 5 minutes on average depending on scene size and input.",
      "Built the Obsphera.ai .splat viewer in Three.js and React.",
      "Extended the open-source SuperSplat editor for .splat editing instead of building one from scratch, saving an estimated 6+ months of development.",
      "Built the first Classic Car Metaland for Roarington using Three.js, Angular SSR and Pixel Streaming (Arcware, Unreal Engine).",
      "Delivered immersive 3D client experiences with Three.js, GSAP, React, Angular, Next.js and Remix.",
      "Modeled and optimized custom 3D scenes in Blender for real-time web rendering.",
      "Mentored junior developers.",
    ],
  },
  {
    id: "weown",
    role: "Senior Frontend Engineer",
    company: "WeOwn d.o.o.",
    place: "Sarajevo",
    type: "Full-time",
    start: "Aug 2019",
    end: "Dec 2023",
    startISO: "2019-08",
    points: [
      "Managed blockchain-based fintech systems processing thousands of transactions daily.",
      "Built business and investor fintech platforms on top of the WeOwn blockchain with Angular and TypeScript.",
      "Developed the WeOwn blockchain explorer and wallet.",
      "Designed complex state management for large Angular applications using NgRx.",
      "Integrated MetaMask and on-chain transactions into Angular applications.",
      "Built admin interfaces for blockchain transactions with data tables and charts.",
      "Developed the admin app and Clarity PWA for Definity Markets, with crypto farming, staking and DEFX price charts.",
    ],
  },
  {
    id: "findustrial",
    role: "Senior Frontend Engineer",
    company: "Findustrial GmbH, Austria",
    place: "Remote",
    type: "Part-time",
    start: "Dec 2019",
    end: "Mar 2021",
    startISO: "2019-12",
    points: [
      "Developed the frontend of a pay-per-use business platform in Angular, integrated with IoT devices to track construction machine usage.",
    ],
  },
  {
    id: "freelance",
    role: "Frontend Engineer",
    company: "Freelance",
    place: "Remote",
    type: "Self-employed",
    start: "Jan 2015",
    end: "Aug 2019",
    startISO: "2015-01",
    points: [
      "Built and deployed web apps and websites for multiple clients using React, Angular, jQuery, WordPress and e107.",
      "Delivered several e-commerce shops with integrated online payments.",
      "Created custom WordPress themes and plugins.",
      "Wrote frontend tutorials and guides for developers at virtuooza.com.",
    ],
  },
  {
    id: "werk",
    role: "Frontend Engineer",
    company: "Werk.se, Sweden",
    place: "Remote",
    type: "Contract",
    start: "Mar 2010",
    end: "Jan 2015",
    startISO: "2010-03",
    points: [
      "Built responsive e107 and WordPress themes and custom plugins for client websites, working with designers and content creators.",
    ],
  },
  {
    id: "sudo",
    role: "Frontend Engineer",
    company: "Sudo Host Inc., Canada",
    place: "Remote",
    type: "Contract",
    start: "Feb 2008",
    end: "Mar 2010",
    startISO: "2008-02",
    points: [
      "Built custom themes, plugins and packages for web hosting customers and supported their website setup.",
    ],
  },
];

export type Single = {
  id: string;
  name: string;
  nameBs: string;
  client: string;
  years: string;
  role: string;
  summary: string;
  points: string[];
  stack: string[];
  url?: string;
  art: "splat" | "car" | "shield" | "chain";
  sky: "noon" | "golden" | "dusk" | "night";
};

export const singles: Single[] = [
  {
    id: "obsphera",
    name: "Obsphera.ai",
    nameBs: "Fotografije u 3D",
    client: "OVRLAY Labs",
    years: "2023 – 2025",
    role: "Led a team of 5 · idea to launch in 6 months",
    summary:
      "A service that turns photos and videos into web-optimized 3D models using Gaussian splatting.",
    points: [
      "100+ 3D models processed, including for BMW and Mercedes-Benz",
      "Splatting pipeline on Node.js, Python and AWS SageMaker: about 5 minutes per model",
      "Built the .splat viewer in Three.js and React",
      "Extended SuperSplat instead of writing an editor: an estimated 6+ months saved",
    ],
    stack: ["React", "Next.js", "Three.js", "Node.js", "Python", "AWS SageMaker"],
    url: "https://obsphera.ai",
    art: "splat",
    sky: "golden",
  },
  {
    id: "insurance",
    name: "Configurable insurance platform",
    nameBs: "Jedan kod, sedam klijenata",
    client: "Toni Digital",
    years: "2025 – now",
    role: "Senior Software Developer",
    summary:
      "Angular frontends for digital insurance products, serving 7 clients from one shared codebase through configuration.",
    points: [
      "Nx + pnpm monorepo with shared libraries and incremental builds",
      "Integrations for pricing, policies and payments",
      "Runs on Microsoft Azure",
    ],
    stack: ["Angular", "TypeScript", "Nx", "pnpm", "Azure"],
    art: "shield",
    sky: "noon",
  },
  {
    id: "roarington",
    name: "Classic Car Metaland",
    nameBs: "Virtuelni salon klasika",
    client: "Roarington · via OVRLAY Labs",
    years: "2023 – 2025",
    role: "Built the first Metaland",
    summary:
      "A virtual home for 20th-century classic cars: showrooms, community and digital twins.",
    points: [
      "Three.js and Angular SSR",
      "Pixel Streaming with Arcware and Unreal Engine",
    ],
    stack: ["Three.js", "Angular SSR", "Pixel Streaming", "Unreal Engine"],
    url: "https://roarington.com",
    art: "car",
    sky: "dusk",
  },
  {
    id: "weown",
    name: "WeOwn blockchain platform",
    nameBs: "Fintech na blockchainu",
    client: "WeOwn",
    years: "2019 – 2023",
    role: "Senior Frontend Engineer",
    summary:
      "Business and investor fintech platforms, a blockchain explorer and a wallet, processing thousands of transactions daily.",
    points: [
      "Complex NgRx state for large Angular apps",
      "MetaMask and on-chain transactions",
      "Admin tools with data tables and charts",
    ],
    stack: ["Angular", "TypeScript", "NgRx", "MetaMask"],
    art: "chain",
    sky: "night",
  },
];

export type BSide = { client: string; name: string; url?: string; tags: string[] };

export const bsides: BSide[] = [
  { client: "Definity", name: "Clarity PWA", tags: ["Angular", "PWA", "DeFi"] },
  { client: "Definity", name: "Admin interface", tags: ["Angular", "Data grids"] },
  { client: "WeOwn", name: "Wallet", tags: ["Angular", "Blockchain"] },
  { client: "WeOwn", name: "Investor app", tags: ["Angular", "PWA"] },
  { client: "WeOwn", name: "Business platform", tags: ["Angular", "Blockchain"] },
  { client: "WeOwn", name: "Market operator app", tags: ["Angular"] },
  { client: "WeOwn", name: "Money Turtle", tags: ["Angular", "PWA"] },
  { client: "Findustrial", name: "Pay-per-use platform", url: "https://app.findustrial.io", tags: ["Angular", "IoT"] },
  { client: "Personal", name: "Speed coding: brick breaker", url: "https://www.youtube.com/watch?v=N8jMzuNdSew", tags: ["Canvas", "JavaScript", "Video"] },
];

export const skills: { group: string; items: string[] }[] = [
  { group: "Languages", items: ["TypeScript", "JavaScript", "HTML", "CSS", "Python"] },
  { group: "Frontend", items: ["Angular", "React", "Next.js", "Remix", "Vue", "Astro", "NgRx"] },
  { group: "3D & graphics", items: ["Three.js", "GSAP", "Gaussian splatting", "Pixel Streaming", "Blender"] },
  { group: "Backend & cloud", items: ["Node.js", "Express", "Hono", "Cloudflare Workers", "Microsoft Azure", "AWS (incl. SageMaker)", "Docker"] },
  { group: "Data", items: ["PostgreSQL", "MySQL", "MongoDB", "Prisma", "Drizzle"] },
  { group: "Monorepos & build", items: ["Nx", "pnpm workspaces", "npm"] },
  { group: "AI & agentic development", items: ["Claude", "Cursor", "Google Antigravity (Gemini)", "AI integrations"] },
  { group: "CMS", items: ["Contentful", "Strapi", "PocketBase", "Backendless", "WordPress", "Webflow"] },
  { group: "Web3", items: ["Blockchain wallets and explorers", "MetaMask", "DeFi (staking, farming)"] },
  { group: "Tools", items: ["Git", "Linux", "Zsh", "VS Code", "Neovim", "Figma", "Photoshop", "GIMP", "Inkscape"] },
];

export const education = {
  degree: "Master of Bosnian Language and Literature",
  school: "University of Sarajevo",
  years: "2004 – 2010",
};

export const languages = [
  { name: "Bosnian, Croatian, Serbian", level: "Native" },
  { name: "English", level: "Professional working proficiency" },
];

export const references = [
  { name: "Florian Batliner-Staber", role: "OVRLAY Labs d.o.o., Sarajevo", email: "florian.batliner@ovrlay.world" },
  { name: "Ermin Džinić", role: "AWS", email: "ermindzinic@gmail.com" },
  { name: "Anil Mujagić", role: "CTO, ZeKju", email: "anil.mujagic@gmail.com" },
  { name: "Darko Suljić", role: "CTO, Olympia Tech", email: "darko_suljic@outlook.com" },
  { name: "Ajdin Kahrović", role: "Engineering Manager, Defi App", email: "kahrovic@hotmail.com" },
];

export type Memory = {
  year: string;
  title: string;
  titleBs: string;
  note?: string;
  image?: "sarajevo" | "qhello" | "pascal" | "cetvrtagim" | "ffs" | "samiriadela" | "baby" | "samirikerim";
  alt?: string;
};

// Side B: the origin story, oldest first.
export const origin: Memory[] = [
  { year: "1984", title: "Born in Sarajevo", titleBs: "Rođen u Sarajevu", image: "sarajevo", alt: "Painted illustration of the Sarajevo City Hall, Vijećnica" },
  { year: "1998", title: "First program, in QBasic", titleBs: "Prvi program", note: "PRINT \"Hello World\". It worked, and that was that.", image: "qhello", alt: "QBasic editor showing PRINT \"Hello World\"" },
  { year: "2001–03", title: "Pascal, on the school team", titleBs: "Takmičenja u Pascalu", note: "Three years competing in programming for my high school.", image: "pascal", alt: "Turbo Pascal source code on a blue editor screen" },
  { year: "2003", title: "Graduated from Četvrta gimnazija Ilidža", titleBs: "Matura", image: "cetvrtagim", alt: "Painted illustration of Četvrta gimnazija Ilidža" },
  { year: "2004", title: "My first web page", titleBs: "Prva web stranica", note: "For a local business. HTML, CSS and a little JavaScript, then a small design studio with a school friend." },
  { year: "2005–12", title: "akirapowered.com", titleBs: "Teme i pluginovi", note: "Free and premium WordPress and e107 themes and plugins. It taught me the craft and brought friends from all over the world." },
  { year: "2008", title: "First remote job, for Canada", titleBs: "Prvi posao na daljinu", note: "Sudo Host Inc. The start of 18 years of shipping for the web." },
  { year: "2010", title: "Master's degree, University of Sarajevo", titleBs: "Magistar književnosti", note: "Bosnian Language and Literature. Words and code, both.", image: "ffs", alt: "Painted illustration of the University of Sarajevo Faculty of Philosophy" },
  { year: "2013", title: "Married", titleBs: "Vjenčanje", image: "samiriadela", alt: "Painted portrait of Samir and his wife" },
  { year: "2014", title: "Became a father", titleBs: "Postao sam otac", image: "baby", alt: "Painted portrait of Samir holding his newborn child" },
  { year: "2017–19", title: "virtuooza.com", titleBs: "Tutorijali", note: "I learned everything online from people who shared, so I wrote tutorials for the next generation." },
  { year: "Today", title: "Still building, with company", titleBs: "I dalje gradim", image: "samirikerim", alt: "Painted portrait of Samir and Kerim at a desk" },
];
