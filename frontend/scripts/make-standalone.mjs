import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDirectory = resolve(frontendDirectory, 'dist');
let html = await readFile(resolve(distDirectory, 'index.html'), 'utf8');

const scriptMatch = html.match(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/i);
const styleMatch = html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/i);
if (!scriptMatch || !styleMatch) throw new Error('Vite output did not contain the expected JavaScript and CSS files.');

const scriptPath = resolve(distDirectory, scriptMatch[1].replace(/^\//, ''));
const stylePath = resolve(distDirectory, styleMatch[1].replace(/^\//, ''));
const [script, style] = await Promise.all([readFile(scriptPath, 'utf8'), readFile(stylePath, 'utf8')]);
const safeScript = script.replace(/<\/script/gi, '<\\/script');
html = html.replace(scriptMatch[0], () => `<script type="module">${safeScript}</script>`);
html = html.replace(styleMatch[0], () => `<style>${style}</style>`);

const outputPath = resolve(frontendDirectory, 'standalone.html');
await writeFile(outputPath, html, 'utf8');
console.log(`Created ${outputPath}`);
