import { copyFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'esbuild'

const project = resolve(import.meta.dirname, '..')
const output = resolve(project, 'build/browser')
await mkdir(output, { recursive: true })

for (const [source, outfile] of [
  ['src/worker.ts', 'luals-worker.js'],
  ['src/worker-client.ts', 'worker-client.js'],
  ['src/browser-smoke.ts', 'browser-smoke.js'],
]) {
  await build({
    entryPoints: [resolve(project, source)],
    outfile: resolve(output, outfile),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    sourcemap: true,
    external: ['node:module'],
  })
}

await copyFile(
  resolve(project, 'vendor/wasmoon/build/glue.wasm'),
  resolve(output, 'glue.wasm'),
)
console.log(`Built browser artifacts in ${output}`)
