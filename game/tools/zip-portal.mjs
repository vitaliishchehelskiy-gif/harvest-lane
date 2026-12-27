// Packs dist-<portal> into harvest-lane-<portal>.zip with index.html at the root of the archive.
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const portal = process.argv[2], dist = `dist-${portal}`, name = `harvest-lane-${portal}.zip`;
// The bridge config lives with the shared audio and icons, only Playgama reads it.
if (portal === 'crazygames') rmSync(`${dist}/playgama-bridge-config.json`, { force: true });
const files = readdirSync(dist, { recursive: true });
if (!files.includes('index.html')) throw new Error(`${dist} has no index.html`);
const odd = files.filter((f) => !/^[\w./-]+$/.test(f));
if (odd.length) throw new Error(`File names must be Latin without spaces: ${odd.join(', ')}`);
rmSync(name, { force: true });
execFileSync('zip', ['-qr9X', resolve(name), '.'], { cwd: dist });
console.log(`${name}: ${files.length} entries, ${(statSync(name).size / 1e6).toFixed(2)} MB`);
