import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const assetsDir = join(process.cwd(), 'dist', 'assets');
const isDemoBuild = process.env.VITE_DEMO_MODE === 'true';
const forbiddenPatterns = isDemoBuild ? [] : [/Demo@/i, /@demo\.resqnet\.app/i];

let maxInitialBytes = 0;
const files = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));

for (const file of files) {
  const fullPath = join(assetsDir, file);
  const size = statSync(fullPath).size;
  if (file.startsWith('index-')) {
    maxInitialBytes = Math.max(maxInitialBytes, size);
  }
  if (forbiddenPatterns.length > 0) {
    const content = readFileSync(fullPath, 'utf8');
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(content)) {
        console.error(`[check-bundle] Forbidden credential pattern ${pattern} found in ${file}`);
        process.exit(1);
      }
    }
  }
}

console.log(`[check-bundle] Verified ${files.length} JS bundle files (index chunk: ${(maxInitialBytes / 1024).toFixed(1)} kB).`);
