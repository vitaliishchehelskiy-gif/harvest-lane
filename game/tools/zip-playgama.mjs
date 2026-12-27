// Packs dist-playgama into harvest-lane-playgama.zip with index.html at the root of the archive.
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const zip = resolve('harvest-lane-playgama.zip');
const files = readdirSync('dist-playgama', { recursive: true });
if (!files.includes('index.html')) throw new Error('dist-playgama has no index.html');
const odd = files.filter((f) => !/^[\w./-]+$/.test(f));
if (odd.length) throw new Error(`File names must be Latin without spaces: ${odd.join(', ')}`);
rmSync(zip, { force: true });
execFileSync('zip', ['-qr9X', zip, '.'], { cwd: 'dist-playgama' });
console.log(`harvest-lane-playgama.zip: ${files.length} entries, ${(statSync(zip).size / 1e6).toFixed(2)} MB`);
