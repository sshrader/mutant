// Bundles src/launch.mjs for the browser into public/launch.js (window.MutantLaunch). Run by `npm run build` (Railway runs it on deploy).
import { build } from 'esbuild';
await build({
  entryPoints: ['src/launch.mjs'], outfile: 'public/launch.js', bundle: true, format: 'iife', globalName: 'MutantLaunch', platform: 'browser', target: 'es2020', minify: true,
  inject: ['src/shim.mjs'], define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' }, logLevel: 'info'
});
