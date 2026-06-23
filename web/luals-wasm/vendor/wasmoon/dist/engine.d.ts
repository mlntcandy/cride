import { CreateEngineOptions } from './types';
import Global from './global';
import type LuaWasm from './luawasm';
export default class LuaEngine {
    private cmodule;
    global: Global;
    constructor(cmodule: LuaWasm, { openStandardLibs, injectObjects, enableProxy, traceAllocations, functionTimeout, }?: CreateEngineOptions);
    /**
     * Executes Lua code from a string asynchronously.
     * @param script - Lua script to execute.
     * @returns A Promise that resolves to the result returned by the Lua script execution.
     */
    doString(script: string): Promise<any>;
    /**
     * Executes Lua code from a file asynchronously.
     * @param filename - Path to the Lua script file.
     * @returns - A Promise that resolves to the result returned by the Lua script execution.
     */
    doFile(filename: string): Promise<any>;
    /**
     * Executes Lua code from a string synchronously.
     * @param script - Lua script to execute.
     * @returns - The result returned by the Lua script.
     */
    doStringSync(script: string): any;
    /**
     * Executes Lua code from a file synchronously.
     * @param filename - Path to the Lua script file.
     * @returns - The result returned by the Lua script.
     */
    doFileSync(filename: string): any;
    private callByteCode;
}
