import { LuaFactory, type LuaEngine } from 'wasmoon'

export interface LuaLsAssets {
  [virtualPath: string]: string | Uint8Array
}

export interface LuaLsWasmoonOptions {
  /** URL/path of a Wasmoon glue.wasm built with lpeglabel. */
  wasmUri?: string
  /** Register the lpeglabel module exported by the custom runtime. */
  registerLpegLabel?: boolean
}

export interface JsonRpcMessage {
  jsonrpc?: '2.0'
  id?: string | number | null
  method?: string
  params?: unknown
  result?: unknown
  error?: unknown
}

export class LuaLsWasmoon {
  private constructor(
    private readonly factory: LuaFactory,
    private readonly lua: LuaEngine,
    private readonly files: Map<string, string | Uint8Array>,
    private readonly emfs: any,
  ) {}

  static async create(
    assets: LuaLsAssets,
    options: LuaLsWasmoonOptions = {},
  ): Promise<LuaLsWasmoon> {
    const factory = new LuaFactory(options.wasmUri)
    const files = new Map<string, string | Uint8Array>()
    const runtime = await factory.getLuaModule()

    for (const [name, content] of Object.entries(assets)) {
      const path = normalizePath(name)
      files.set(path, content)
      factory.mountFileSync(runtime, path, content)
    }

    const lua = await factory.createEngine()
    const emfs = (runtime as any).module.FS
    if (options.registerLpegLabel) {
      ;(runtime as any).module.ccall(
        'wasmoon_open_lpeglabel',
        null,
        ['number'],
        [lua.global.address],
      )
    }
    const started = performance.now()
    const host = {
      fs_exists: (path: string) => emfs.analyzePath(normalizePath(path)).exists,
      fs_is_directory: (path: string) => {
        try {
          return emfs.isDir(emfs.stat(normalizePath(path)).mode)
        } catch {
          return false
        }
      },
      fs_type: (path: string) => {
        const normalized = normalizePath(path)
        try {
          const mode = emfs.stat(normalized).mode
          if (emfs.isDir(mode)) return 'directory'
          if (emfs.isLink(mode)) return 'symlink'
          return 'regular'
        } catch {
          return 'not_found'
        }
      },
      fs_list: (path: string) => listDirectory(emfs, path),
      fs_mkdir: (path: string) => {
        emfs.mkdirTree(normalizePath(path))
        return true
      },
      fs_remove: (path: string) => {
        const normalized = normalizePath(path)
        try {
          const mode = emfs.stat(normalized).mode
          if (emfs.isDir(mode)) emfs.rmdir(normalized)
          else emfs.unlink(normalized)
          files.delete(normalized)
          return true
        } catch {
          return false
        }
      },
      fs_copy: (source: string, target: string) => {
        try {
          const content = emfs.readFile(normalizePath(source))
          emfs.writeFile(normalizePath(target), content)
          return true
        } catch {
          return false
        }
      },
      wall_time: () => Date.now(),
      monotonic_time: () => performance.now() - started,
      log: (level: string, ...args: unknown[]) => console[level === 'error' ? 'error' : 'warn'](...args),
    }
    lua.global.set('__luals_host', host)

    return new LuaLsWasmoon(factory, lua, files, emfs)
  }

  async start(beeShims: string, bootstrap: string): Promise<void> {
    await this.lua.doString(`
      package.path = table.concat({
        '/luals/script/?.lua',
        '/luals/script/?/init.lua',
        '/luals/3rd/?.lua',
        '/luals/3rd/?/init.lua',
        package.path,
      }, ';')
    `)
    await this.lua.doString(beeShims)
    await this.lua.doString(bootstrap)
  }

  async runtimeVersion(): Promise<string> {
    return this.lua.doString('return _VERSION')
  }

  async handle(message: JsonRpcMessage): Promise<JsonRpcMessage[]> {
    const handle = this.lua.global.get('__luals_handle') as (message: JsonRpcMessage) => JsonRpcMessage[]
    return asArray<JsonRpcMessage>(await handle(message))
  }

  async updateFile(path: string, content: string | Uint8Array): Promise<JsonRpcMessage[]> {
    const normalized = normalizePath(path)
    const event = this.files.has(normalized) ? 'change' : 'create'
    this.files.set(normalized, content)
    await this.factory.mountFile(normalized, content)
    return this.emitFileEvent(event, normalized)
  }

  async poll(): Promise<JsonRpcMessage[]> {
    const poll = this.lua.global.get('__luals_poll') as () => JsonRpcMessage[]
    return asArray<JsonRpcMessage>(await poll())
  }

  async status(): Promise<Record<string, unknown>> {
    const status = this.lua.global.get('__luals_status') as () => Record<string, unknown>
    return await status()
  }

  async removeFile(path: string): Promise<JsonRpcMessage[]> {
    const normalized = normalizePath(path)
    this.files.delete(normalized)
    try {
      this.emfs.unlink(normalized)
    } catch {
      // Deleting an already absent editor file is idempotent.
    }
    return this.emitFileEvent('delete', normalized)
  }

  close(): void {
    this.lua.global.close()
  }

  private async emitFileEvent(event: string, path: string): Promise<JsonRpcMessage[]> {
    const emit = this.lua.global.get('__luals_file_event') as (
      event: string,
      path: string,
    ) => JsonRpcMessage[]
    return asArray<JsonRpcMessage>(await emit(event, path))
  }
}

function asArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') return Object.values(value) as T[]
  return []
}

function normalizePath(path: string): string {
  const parts: string[] = []
  for (const part of path.replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return `/${parts.join('/')}`
}

function listDirectory(emfs: any, path: string): Record<number, string> {
  const directory = normalizePath(path).replace(/\/$/, '')
  try {
    const children = emfs.readdir(directory).filter((name: string) => name !== '.' && name !== '..')
    return Object.fromEntries(
      children.map((name: string, index: number) => [index + 1, `${directory}/${name}`]),
    )
  } catch {
    return {}
  }
}
