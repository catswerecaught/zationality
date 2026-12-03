import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const destination = process.argv[2];
if (!destination) throw new Error('Usage: npm run integrate:site -- /absolute/path/to/website');
await mkdir(path.join(destination, 'zationality'), { recursive: true });
await cp('dist', path.join(destination, 'zationality'), { recursive: true });
await mkdir(path.join(destination, 'api'), { recursive: true });
await build({ entryPoints: ['server/app.ts'], outfile: path.join(destination, 'api/zationality.js'), bundle: true, platform: 'node', format: 'esm', target: 'node22', banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" } });
const bundleFile = path.join(destination, 'api/zationality.js');
await writeFile(bundleFile, (await readFile(bundleFile, 'utf8')).replace(/[ \t]+$/gm, ''));
const configFile = path.join(destination, 'vercel.json');
let config = {};
try { config = JSON.parse(await readFile(configFile, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
config.functions = { ...config.functions, 'api/zationality.js': { maxDuration: 300 } };
config.rewrites = [...(config.rewrites || []).filter(rule => !rule.source.startsWith('/zationality')), { source: '/zationality', destination: '/zationality/index.html' }, { source: '/zationality/', destination: '/zationality/index.html' }];
await writeFile(configFile, JSON.stringify(config, null, 2) + '\n');
await cp('DEPLOYMENT.md', path.join(destination, 'ZATIONALITY_DEPLOYMENT.md'));
console.log('Integrated Zationality into', destination);
