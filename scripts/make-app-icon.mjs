// Generates the Orderly app icon (SVG + PNG) from the Lucide "waypoints" glyph (ISC License).
// Usage: node scripts/make-app-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="#63b0ff"/>
      <stop offset="0.5" stop-color="#1e7bf7"/>
      <stop offset="1" stop-color="#0a55d8"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.2" r="0.75">
      <stop offset="0" stop-color="#c9e4ff" stop-opacity="0.55"/>
      <stop offset="0.6" stop-color="#c9e4ff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="0.42" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="16" stdDeviation="20" flood-color="#00256e" flood-opacity="0.38"/>
    </filter>
  </defs>
  <!-- rounded square (continuous-corner feel) -->
  <rect x="64" y="64" width="896" height="896" rx="212" fill="url(#bg)"/>
  <rect x="64" y="64" width="896" height="896" rx="212" fill="url(#glow)"/>
  <rect x="64" y="64" width="896" height="896" rx="212" fill="url(#sheen)"/>
  <rect x="66" y="66" width="892" height="892" rx="210" fill="none" stroke="#ffffff" stroke-opacity="0.3" stroke-width="4"/>

  <!-- Lucide "waypoints" glyph (ISC License), scaled up and centered -->
  <g transform="translate(236 236) scale(23)" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" filter="url(#soft)">
    <path d="m10.586 5.414-5.172 5.172"/>
    <path d="m18.586 13.414-5.172 5.172"/>
    <path d="M6 12h12"/>
    <circle cx="12" cy="20" r="2.15" fill="#ffffff"/>
    <circle cx="12" cy="4" r="2.15" fill="#ffffff"/>
    <circle cx="20" cy="12" r="2.15" fill="#ffffff"/>
    <circle cx="4" cy="12" r="2.15" fill="#ffffff"/>
  </g>
</svg>
`;

const svgPath = path.join(root, 'src-tauri', 'icons', 'app-icon.svg');
fs.mkdirSync(path.dirname(svgPath), { recursive: true });
fs.writeFileSync(svgPath, svg, 'utf8');

const pngPath = path.join(root, 'app-icon.png');
await sharp(Buffer.from(svg)).resize(1024, 1024).png().toFile(pngPath);
console.log('wrote', svgPath);
console.log('wrote', pngPath);
