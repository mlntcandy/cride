import LuaEngine from './engine';
import LuaWasm from './luawasm';
import { CreateEngineOptions, EnvironmentVariables } from './types';
/**
 * Represents a factory for creating and configuring Lua engines.
 */
export default class LuaFactory {
    private luaWasmPromise;
    /**
     * Constructs a new LuaFactory instance.
     * @param [customWasmUri] - Custom URI for the Lua WebAssembly module.
     * @param [environmentVariables] - Environment variables for the Lua engine.
     */
    constructor(customWasmUri?: string, environmentVariables?: EnvironmentVariables);
    /**
     * Mounts a file in the Lua environment asynchronously.
     * @param path - Path to the file in the Lua environment.
     * @param content - Content of the file to be mounted.
     * @returns - A Promise that resolves once the file is mounted.
     */
    mountFile(path: string, content: string | ArrayBufferView): Promise<void>;
    /**
     * Mounts a file in the Lua environment synchronously.
     * @param luaWasm - Lua WebAssembly module.
     * @param path - Path to the file in the Lua environment.
     * @param content - Content of the file to be mounted.
     */
    mountFileSync(luaWasm: LuaWasm, path: string, content: string | ArrayBufferView): void;
    /**
     * Creates a Lua engine with the specified options.
     * @param [options] - Configuration options for the Lua engine.
     * @returns - A Promise that resolves to a new LuaEngine instance.
     */
    createEngine(options?: CreateEngineOptions): Promise<LuaEngine>;
    /**
     * Gets the Lua WebAssembly module.
     * @returns - A Promise that resolves to the Lua WebAssembly module.
     */
    getLuaModule(): Promise<LuaWasm>;
}
