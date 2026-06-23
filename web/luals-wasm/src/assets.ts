import type { LuaLsAssets } from './index.js'

export interface LuaLsAssetBundle {
  format: 1
  upstream: {
    repository: string
    commit: string
  }
  ccTweaked?: {
    ccTweakedVersion: string
    modules: number
    generatedMethods: number
    generatedFields?: number
    generatedGlobals?: number
  }
  files: Record<string, string>
}

export async function fetchLuaLsAssets(url: string): Promise<{
  assets: LuaLsAssets
  beeShims: string
  bootstrap: string
  upstream: LuaLsAssetBundle['upstream']
}> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Failed to fetch LuaLS assets: ${response.status}`)

  let bytes = new Uint8Array(await response.arrayBuffer())
  // Some static servers send .gz files with Content-Encoding: gzip. fetch()
  // transparently decodes those responses, so only decompress when the bytes
  // still contain a gzip header.
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
  if (url.endsWith('.gz') && isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser does not support DecompressionStream(gzip)')
    }
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
    bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  }

  const bundle = JSON.parse(new TextDecoder().decode(bytes)) as LuaLsAssetBundle
  if (bundle.format !== 1) throw new Error(`Unsupported LuaLS asset format: ${bundle.format}`)

  const beeShims = bundle.files['/port/bee-shims.lua']
  const bootstrap = bundle.files['/port/bootstrap.lua']
  if (!beeShims || !bootstrap) throw new Error('LuaLS asset bundle is missing port bootstrap files')

  return { assets: bundle.files, beeShims, bootstrap, upstream: bundle.upstream }
}
