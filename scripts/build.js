/** Monta a extensão em `dist/`, pronta para "Carregar sem compactação". */
import { cp, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

const OUT = 'dist';
const SCRIPTS = { app: 'src/app.js', background: 'src/background.js', site: 'src/site.js' };
const STATIC = ['manifest.json', 'index.html', 'style.css', 'modelo-curva.json', 'assets'];

await mkdir(OUT, { recursive: true });
await Promise.all([
  // Sem minificar, para qualquer pessoa poder ler o que o navegador executa.
  build({ entryPoints: SCRIPTS, outdir: OUT, bundle: true, format: 'iife', target: 'chrome116', charset: 'utf8' }),
  ...STATIC.map((name) => cp(`src/${name}`, `${OUT}/${name}`, { recursive: true })),
]);
