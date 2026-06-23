import type LuaWasm from './luawasm';
import Thread from './thread';
import LuaTypeExtension from './type-extension';
import { LuaLibraries } from './types';
/**
 * Represents the global state of the Lua engine.
 */
export default class Global extends Thread {
    private memoryStats;
    private allocatorFunctionPointer;
    /**
     * Constructs a new Global instance.
     * @param cmodule - The Lua WebAssembly module.
     * @param shouldTraceAllocations - Whether to trace memory allocations.
     */
    constructor(cmodule: LuaWasm, shouldTraceAllocations: boolean);
    /**
     * Closes the global state of the Lua engine.
     */
    close(): void;
    /**
     * Registers a type extension for Lua objects.
     * Higher priority is more important and will be evaluated first.
     * Allows library users to specify custom types
     * @param priority - Priority of the type extension.
     * @param extension - The type extension to register.
     */
    registerTypeExtension(priority: number, extension: LuaTypeExtension<unknown>): void;
    /**
     * Loads a default Lua library.
     * @param library - The Lua library to load.
     */
    loadLibrary(library: LuaLibraries): void;
    /**
     * Retrieves the value of a global variable.
     * @param name - The name of the global variable.
     * @returns - The value of the global variable.
     */
    get(name: string): any;
    /**
     * Sets the value of a global variable.
     * @param name - The name of the global variable.
     * @param value - The value to set for the global variable.
     */
    set(name: string, value: unknown): void;
    getTable(name: string, callback: (index: number) => void): void;
    /**
     * Gets the amount of memory used by the Lua engine. Can only be used if the state was created with the `traceAllocations` option set to true.
     * @returns - The amount of memory used in bytes.
     */
    getMemoryUsed(): number;
    /**
     * Gets the maximum memory allowed for the Lua engine. Can only be used if the state was created with the `traceAllocations` option set to true.
     * @returns - The maximum memory allowed in bytes, or undefined if not set.
     */
    getMemoryMax(): number | undefined;
    /**
     * Sets the maximum memory allowed for the Lua engine. Can only be used if the state was created with the `traceAllocations` option set to true.
     * @param max - The maximum memory allowed in bytes, or undefined for unlimited.
     */
    setMemoryMax(max: number | undefined): void;
    private getMemoryStatsRef;
}
