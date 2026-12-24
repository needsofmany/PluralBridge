import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
await build({
    absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
    entryPoints: ['member-notes-entry.js'],
    outfile: '../src/js/member-notes.js',
    bundle: true,
    minify: true,
    format: 'iife',
    legalComments: 'inline'
});
