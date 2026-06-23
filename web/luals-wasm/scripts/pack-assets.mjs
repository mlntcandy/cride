import { gzipSync } from 'node:zlib'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { patchLuaLsAsset } from '../dist/luals-patches.js'

const project = resolve(import.meta.dirname, '..')
const upstream = resolve(project, 'vendor/lua-language-server')
const output = resolve(project, 'build/browser')
const files = {}
const includedExtensions = new Set(['.lua', '.json', '.jsonc', '.txt'])
const upstreamInfo = JSON.parse(await readFile(resolve(upstream, 'UPSTREAM.json'), 'utf8'))
const ccTweakedTypes = process.env.CC_TWEAKED_TYPES_DIR

for (const directory of ['script', 'meta', 'locale']) {
  await collect(resolve(upstream, directory), `/luals/${directory}`)
}
if (ccTweakedTypes) {
  await collect(resolve(ccTweakedTypes), '/libraries/cc-tweaked')
  // LuaLS exposes names from external-library globals, but intentionally
  // collapses their values to unknown. Analyze the generated API declarations
  // as a workspace meta file so global and member types participate normally.
  files['/workspace/cc-tweaked-meta.lua'] = files['/libraries/cc-tweaked/java-apis.lua']
  delete files['/libraries/cc-tweaked/java-apis.lua']
}
files['/port/bee-shims.lua'] = await readFile(resolve(project, 'src/bee-shims.lua'), 'utf8')
files['/port/bootstrap.lua'] = await readFile(resolve(project, 'src/bootstrap.lua'), 'utf8')
if (ccTweakedTypes) {
  files['/workspace/.luarc.json'] = await readFile(resolve(project, 'src/cc-tweaked.luarc.json'), 'utf8')
}

const bundle = {
  format: 1,
  upstream: upstreamInfo,
  ccTweaked: ccTweakedTypes
    ? JSON.parse(await readFile(resolve(ccTweakedTypes, 'manifest.json'), 'utf8'))
    : undefined,
  files,
}

await mkdir(output, { recursive: true })
const json = JSON.stringify(bundle)
await writeFile(resolve(output, 'luals-assets.json.gz'), gzipSync(json, { level: 9 }))
await writeFile(resolve(output, 'luals-assets.manifest.json'), JSON.stringify({
  ...bundle.upstream,
  ccTweaked: bundle.ccTweaked,
  format: bundle.format,
  files: Object.keys(files).length,
  uncompressedBytes: Buffer.byteLength(json),
}, null, 2))

console.log(`Packed ${Object.keys(files).length} files (${Buffer.byteLength(json)} bytes uncompressed)`)

async function collect(directory, virtualDirectory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const diskPath = join(directory, entry.name)
    const virtualPath = `${virtualDirectory}/${entry.name}`
    if (entry.isDirectory()) {
      await collect(diskPath, virtualPath)
      continue
    }
    if (!entry.isFile() || !hasIncludedExtension(entry.name)) continue
    const original = await readFile(diskPath)
    files[virtualPath] = new TextDecoder().decode(patchLuaLsAsset(virtualPath, original))
  }
}

function hasIncludedExtension(name) {
  const dot = name.lastIndexOf('.')
  return dot >= 0 && includedExtensions.has(name.slice(dot).toLowerCase())
}
