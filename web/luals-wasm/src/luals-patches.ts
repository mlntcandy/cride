/** Apply source-level compatibility fixes required by the pure-Lua Bee path shim. */
export function patchLuaLsAsset(virtualPath: string, content: Uint8Array): Uint8Array {
  if (virtualPath !== '/luals/script/fs-utility.lua') return content

  let source = new TextDecoder().decode(content)
  const pathPattern = /elseif type\(path\) == 'table' then\r?\n        return path/
  const targetPattern = /if type\(target\) == 'table' then\r?\n                ---@cast target dummyfs/
  if (!pathPattern.test(source) || !targetPattern.test(source)) {
    throw new Error('LuaLS fs-utility compatibility patch no longer matches upstream source')
  }
  source = source.replace(
    pathPattern,
    "elseif path.type == 'dummy' then\n        return path",
  )
  source = source.replace(
    targetPattern,
    "if target.type == 'dummy' then\n                ---@cast target dummyfs",
  )
  return new TextEncoder().encode(source)
}
