import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist', 'assets');
const serverBundle = path.resolve(process.cwd(), 'dist-server', 'server.js');

const MAX_CLIENT_JS_KB = Number(process.env.BUDGET_CLIENT_JS_KB || 4000);
const MAX_SERVER_KB = Number(process.env.BUDGET_SERVER_KB || 600);

function toKb(bytes) {
  return Math.round((bytes / 1024) * 10) / 10;
}

if (!fs.existsSync(distDir)) {
  console.error('Bundle budget check failed: dist/assets not found. Run npm run build first.');
  process.exit(1);
}

const files = fs.readdirSync(distDir);
const jsBytes = files
  .filter((f) => f.endsWith('.js'))
  .reduce((acc, f) => acc + fs.statSync(path.join(distDir, f)).size, 0);
const cssBytes = files
  .filter((f) => f.endsWith('.css'))
  .reduce((acc, f) => acc + fs.statSync(path.join(distDir, f)).size, 0);
const serverBytes = fs.existsSync(serverBundle) ? fs.statSync(serverBundle).size : 0;

const clientJsKb = toKb(jsBytes);
const clientCssKb = toKb(cssBytes);
const serverKb = toKb(serverBytes);

console.log(
  `Bundle report | client JS: ${clientJsKb} KB (limit ${MAX_CLIENT_JS_KB} KB) | client CSS: ${clientCssKb} KB | server JS: ${serverKb} KB (limit ${MAX_SERVER_KB} KB)`,
);

let failed = false;
if (clientJsKb > MAX_CLIENT_JS_KB) {
  console.error(`Client JS bundle exceeded budget (${clientJsKb} KB > ${MAX_CLIENT_JS_KB} KB).`);
  failed = true;
}
if (serverKb > MAX_SERVER_KB) {
  console.error(`Server JS bundle exceeded budget (${serverKb} KB > ${MAX_SERVER_KB} KB).`);
  failed = true;
}

if (failed) {
  process.exit(1);
}
console.log('Bundle budget check passed.');
