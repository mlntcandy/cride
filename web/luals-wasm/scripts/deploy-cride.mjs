import { copyFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const project = resolve(import.meta.dirname, '..')
const source = resolve(project, 'build/browser')
const destination = resolve(project, '../frontend/public/luals')

await mkdir(destination, { recursive: true })
for (const file of [
  'luals-worker.js',
  'glue.wasm',
  'luals-assets.json.gz',
  'luals-assets.manifest.json',
]) {
  await copyFile(resolve(source, file), resolve(destination, file))
}

console.log(`Deployed LuaLS browser runtime to ${destination}`)
