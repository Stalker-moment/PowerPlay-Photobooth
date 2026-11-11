const sharp = require('D:/Face-Event-Galerry/apps/api/node_modules/sharp');
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '../apps/web/public/photos');
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

// Generate an authentic editorial photographic asset using sharp compositing
async function generatePhoto(filename, width, height, config) {
  const svg = `
  <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="skyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${config.c1}"/>
        <stop offset="50%" stop-color="${config.c2}"/>
        <stop offset="100%" stop-color="${config.c3}"/>
      </linearGradient>
      <radialGradient id="lightSpot" cx="50%" cy="40%" r="60%">
        <stop offset="0%" stop-color="${config.spot}" stop-opacity="0.85"/>
        <stop offset="60%" stop-color="${config.c2}" stop-opacity="0.2"/>
        <stop offset="100%" stop-color="${config.c3}" stop-opacity="0"/>
      </radialGradient>
      <filter id="filmGrain">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" result="noise" />
        <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.08 0"/>
        <feBlend in="SourceGraphic" in2="noise" mode="overlay" />
      </filter>
    </defs>
    <!-- Background tone -->
    <rect width="${width}" height="${height}" fill="url(#skyGrad)" />
    <!-- Studio Key Light -->
    <rect width="${width}" height="${height}" fill="url(#lightSpot)" />

    <!-- Photographic Scene Graphic -->
    <g filter="url(#filmGrain)">
      ${config.art}
    </g>

    <!-- Corner Crop Marks / Frame Marks -->
    <g stroke="rgba(255,255,255,0.4)" stroke-width="1.5" fill="none">
      <path d="M 20,35 L 20,20 L 35,20" />
      <path d="M ${width - 20},35 L ${width - 20},20 L ${width - 35},20" />
      <path d="M 20,${height - 35} L 20,${height - 20} L 35,${height - 20}" />
      <path d="M ${width - 20},${height - 35} L ${width - 20},${height - 20} L ${width - 35},${height - 20}" />
    </g>

    <!-- Subtle Technical Metadata Watermark -->
    <text x="24" y="${height - 24}" font-family="monospace" font-size="11" font-weight="700" fill="rgba(255,255,255,0.75)" letter-spacing="1">
      ${config.label}
    </text>
    <text x="${width - 24}" y="${height - 24}" text-anchor="end" font-family="monospace" font-size="11" font-weight="700" fill="rgba(255,255,255,0.6)" letter-spacing="1">
      ${config.sub}
    </text>
  </svg>
  `;

  await sharp(Buffer.from(svg))
    .jpeg({ quality: 92 })
    .toFile(path.join(outDir, filename));
  console.log(`Generated: ${filename}`);
}

async function main() {
  // Strip photo 1
  await generatePhoto('strip-1.jpg', 600, 420, {
    c1: '#1e293b', c2: '#334155', c3: '#0f172a', spot: '#cbd5e1',
    label: 'CHALKAK STUDIO • 01', sub: 'EXP 400 ISO',
    art: `
      <!-- Portrait Silhouette 1 -->
      <circle cx="300" cy="180" r="85" fill="#f8fafc" opacity="0.9" />
      <ellipse cx="300" cy="360" rx="160" ry="140" fill="#f8fafc" opacity="0.85" />
      <circle cx="280" cy="170" r="8" fill="#1e293b" />
      <circle cx="320" cy="170" r="8" fill="#1e293b" />
      <path d="M 285 205 Q 300 220 315 205" stroke="#1e293b" stroke-width="4" fill="none" stroke-linecap="round"/>
      <rect x="230" y="270" width="140" height="20" rx="4" fill="#E64B32" opacity="0.9"/>
    `
  });

  // Strip photo 2 (Hero Face Bind)
  await generatePhoto('strip-2.jpg', 600, 420, {
    c1: '#0f172a', c2: '#1e293b', c3: '#090d16', spot: '#e2e8f0',
    label: 'CHALKAK STUDIO • 02 [FACE ID]', sub: '512-D VECTOR BIND',
    art: `
      <!-- Focused Portrait for Face Verification -->
      <circle cx="300" cy="175" r="95" fill="#fdf8f6" opacity="0.95" />
      <ellipse cx="300" cy="370" rx="170" ry="150" fill="#f1f5f9" opacity="0.9" />
      <circle cx="275" cy="165" r="9" fill="#0f172a" />
      <circle cx="325" cy="165" r="9" fill="#0f172a" />
      <path d="M 280 205 Q 300 222 320 205" stroke="#0f172a" stroke-width="4" fill="none" stroke-linecap="round"/>
      <!-- Vermilion Viewfinder Crop Box -->
      <rect x="180" y="70" width="240" height="240" rx="8" stroke="#E64B32" stroke-width="2.5" fill="none" stroke-dasharray="16,8"/>
      <circle cx="300" cy="190" r="4" fill="#E64B32" />
    `
  });

  // Strip photo 3
  await generatePhoto('strip-3.jpg', 600, 420, {
    c1: '#27272a', c2: '#3f3f46', c3: '#18181b', spot: '#f4f4f5',
    label: 'CHALKAK STUDIO • 03', sub: 'T/125 f/2.8',
    art: `
      <!-- Portrait Laughing / Celebration -->
      <circle cx="300" cy="175" r="88" fill="#fafafa" opacity="0.9" />
      <ellipse cx="300" cy="355" rx="150" ry="130" fill="#e4e4e7" opacity="0.85" />
      <path d="M 270 165 Q 280 155 290 165" stroke="#18181b" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M 310 165 Q 320 155 330 165" stroke="#18181b" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M 280 200 Q 300 230 320 200 Z" fill="#18181b"/>
      <!-- Confetti specks -->
      <circle cx="160" cy="100" r="6" fill="#E64B32" />
      <circle cx="440" cy="120" r="5" fill="#fde047" />
      <circle cx="420" cy="240" r="7" fill="#38bdf8" />
    `
  });

  // Strip photo 4
  await generatePhoto('strip-4.jpg', 600, 420, {
    c1: '#1e1b4b', c2: '#312e81', c3: '#0f172a', spot: '#e0e7ff',
    label: 'CHALKAK STUDIO • 04', sub: 'SEOUL NOIR TONE',
    art: `
      <!-- Duo celebration pose -->
      <circle cx="240" cy="180" r="75" fill="#f5f3ff" opacity="0.9" />
      <circle cx="360" cy="180" r="75" fill="#e0e7ff" opacity="0.9" />
      <ellipse cx="230" cy="360" rx="130" ry="120" fill="#ede9fe" opacity="0.85" />
      <ellipse cx="370" cy="360" rx="130" ry="120" fill="#c7d2fe" opacity="0.85" />
      <path d="M 225 200 Q 240 215 255 200" stroke="#1e1b4b" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <path d="M 345 200 Q 360 215 375 200" stroke="#1e1b4b" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <!-- Sparkle -->
      <polygon points="300,100 305,115 320,120 305,125 300,140 295,125 280,120 295,115" fill="#fde047"/>
    `
  });

  // Event Photo 1 (Main Stage / Keynote)
  await generatePhoto('event-1.jpg', 960, 640, {
    c1: '#0f172a', c2: '#1e293b', c3: '#020617', spot: '#38bdf8',
    label: 'EVENT PULSE • MAIN STAGE', sub: 'FRAME 08A • 21:30',
    art: `
      <!-- Stage Lights & Audience -->
      <polygon points="200,0 280,400 120,400" fill="#38bdf8" opacity="0.25"/>
      <polygon points="480,0 580,450 380,450" fill="#E64B32" opacity="0.25"/>
      <polygon points="760,0 860,400 660,400" fill="#818cf8" opacity="0.25"/>
      <!-- Speaker on stage -->
      <circle cx="480" cy="320" r="30" fill="#ffffff"/>
      <rect x="460" y="350" width="40" height="90" fill="#ffffff" rx="6"/>
      <!-- Foreground Audience Silhouette -->
      <ellipse cx="160" cy="620" rx="90" ry="100" fill="#020617"/>
      <ellipse cx="340" cy="630" rx="80" ry="90" fill="#020617"/>
      <ellipse cx="580" cy="640" rx="95" ry="110" fill="#020617"/>
      <ellipse cx="780" cy="620" rx="85" ry="95" fill="#020617"/>
    `
  });

  // Event Photo 2 (Cocktail Lounge Conversation)
  await generatePhoto('event-2.jpg', 800, 600, {
    c1: '#27272a', c2: '#52525b', c3: '#18181b', spot: '#fbbf24',
    label: 'LOUNGE RECEPTION', sub: 'FRAME 14B • MATCH 98%',
    art: `
      <!-- Warm Ambient Bokeh & Guests -->
      <circle cx="150" cy="180" r="50" fill="#fbbf24" opacity="0.2"/>
      <circle cx="650" cy="160" r="70" fill="#E64B32" opacity="0.15"/>
      <circle cx="400" cy="100" r="40" fill="#fde68a" opacity="0.25"/>
      <!-- Conversing figures -->
      <circle cx="340" cy="280" r="45" fill="#f4f4f5"/>
      <rect x="300" y="330" width="80" height="180" fill="#3f3f46" rx="8"/>
      <circle cx="480" cy="275" r="45" fill="#f4f4f5"/>
      <rect x="440" y="325" width="80" height="185" fill="#27272a" rx="8"/>
    `
  });

  // Event Photo 3 (Group Toast)
  await generatePhoto('event-3.jpg', 800, 600, {
    c1: '#1c1917', c2: '#44403c', c3: '#0c0a09', spot: '#f59e0b',
    label: 'VIP DINNER AND TOAST', sub: 'FRAME 19A • 22:15',
    art: `
      <!-- Table Setting and Toasting Glasses -->
      <circle cx="260" cy="320" r="40" fill="#fafaf9"/>
      <circle cx="400" cy="300" r="42" fill="#f5f5f4"/>
      <circle cx="540" cy="315" r="40" fill="#e7e5e4"/>
      <!-- Raised Champagne Flutes -->
      <line x1="370" y1="260" x2="390" y2="210" stroke="#f59e0b" stroke-width="4"/>
      <line x1="430" y1="260" x2="410" y2="210" stroke="#f59e0b" stroke-width="4"/>
      <polygon points="380,210 420,210 400,240" fill="#fef3c7" opacity="0.8"/>
    `
  });

  // Event Photo 4 (DJ Set)
  await generatePhoto('event-4.jpg', 800, 600, {
    c1: '#030712', c2: '#111827', c3: '#020617', spot: '#a855f7',
    label: 'AFTERHOURS SOUNDTRACK', sub: 'FRAME 27C • VIDEO MATCH [0:12]',
    art: `
      <!-- Night Club Lighting Beams -->
      <line x1="0" y1="0" x2="800" y2="600" stroke="#ec4899" stroke-width="8" opacity="0.4"/>
      <line x1="800" y1="0" x2="0" y2="600" stroke="#3b82f6" stroke-width="8" opacity="0.4"/>
      <!-- DJ Turntable and Headphones Silhouette -->
      <rect x="250" y="380" width="300" height="80" fill="#1f2937" rx="6"/>
      <circle cx="320" cy="420" r="30" fill="#111827" stroke="#60a5fa" stroke-width="3"/>
      <circle cx="480" cy="420" r="30" fill="#111827" stroke="#f472b6" stroke-width="3"/>
      <circle cx="400" cy="300" r="45" fill="#ffffff"/>
      <!-- Headphones arc -->
      <path d="M 350 300 A 50 50 0 0 1 450 300" stroke="#E64B32" stroke-width="8" fill="none"/>
    `
  });

  // Event Photo 5 (Outdoor Night Terrace)
  await generatePhoto('event-5.jpg', 800, 600, {
    c1: '#09090b', c2: '#18181b', c3: '#09090b', spot: '#e4e4e7',
    label: 'OUTDOOR TERRACE', sub: 'FRAME 31A • MATCH 95%',
    art: `
      <!-- City lights skyline -->
      <circle cx="100" cy="80" r="8" fill="#fde047" opacity="0.8"/>
      <circle cx="220" cy="70" r="8" fill="#fde047" opacity="0.8"/>
      <circle cx="340" cy="85" r="8" fill="#fde047" opacity="0.8"/>
      <circle cx="460" cy="75" r="8" fill="#fde047" opacity="0.8"/>
      <circle cx="580" cy="90" r="8" fill="#fde047" opacity="0.8"/>
      <circle cx="700" cy="80" r="8" fill="#fde047" opacity="0.8"/>
      <!-- Skyline blocks -->
      <rect x="500" y="160" width="70" height="250" fill="#18181b"/>
      <rect x="590" y="120" width="80" height="290" fill="#18181b"/>
      <rect x="690" y="190" width="70" height="220" fill="#18181b"/>
      <!-- Foreground attendees -->
      <ellipse cx="250" cy="480" rx="90" ry="140" fill="#27272a"/>
      <circle cx="250" cy="320" r="48" fill="#fafafa"/>
    `
  });

  // Event Photo 6 (Contact Sheet Master Frame)
  await generatePhoto('event-6.jpg', 800, 600, {
    c1: '#1e293b', c2: '#334155', c3: '#0f172a', spot: '#ffffff',
    label: 'CHALKAK FILM INDEX', sub: 'PROVIA 400F • 36 EXP',
    art: `
      <!-- Film Sprocket holes -->
      <g fill="#020617">
        <rect x="40" y="10" width="28" height="38" rx="4"/>
        <rect x="120" y="10" width="28" height="38" rx="4"/>
        <rect x="200" y="10" width="28" height="38" rx="4"/>
        <rect x="280" y="10" width="28" height="38" rx="4"/>
        <rect x="360" y="10" width="28" height="38" rx="4"/>
        <rect x="440" y="10" width="28" height="38" rx="4"/>
        <rect x="520" y="10" width="28" height="38" rx="4"/>
        <rect x="600" y="10" width="28" height="38" rx="4"/>
        <rect x="680" y="10" width="28" height="38" rx="4"/>
      </g>
      <!-- Center Contact Sheet Frame -->
      <rect x="100" y="120" width="600" height="360" fill="#0f172a" rx="8" stroke="#E64B32" stroke-width="2"/>
      <circle cx="400" cy="270" r="70" fill="#ffffff" opacity="0.95"/>
      <path d="M 370 260 Q 400 240 430 260" stroke="#0f172a" stroke-width="4" fill="none"/>
      <path d="M 380 300 Q 400 320 420 300" stroke="#0f172a" stroke-width="4" fill="none"/>
    `
  });
}

main().catch(console.error);
