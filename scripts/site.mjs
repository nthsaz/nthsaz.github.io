// Copies the built game to the root of the repository, which is what https://nthsaz.github.io shows.
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const page = readFileSync('dist/index.html', 'utf8');
if (page.includes('src/main.ts') || page.length < 200_000) throw new Error('dist/index.html is not the finished game: run "npm run build" first');
for (const file of readdirSync('dist')) copyFileSync(`dist/${file}`, file);
writeFileSync('.nojekyll', ''); // serve the files as they are
console.log(`site: ${readdirSync('dist').join(', ')}`);
