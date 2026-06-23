ROOT = require 'bee.filesystem'.path('/luals')
LOGPATH = '/workspace/.luals/log'
METAPATH = '/luals/meta'
DEVELOP = false

require 'config.env'

local util = require 'utility'
util.enableCloseFunction()
util.enableFormatString()

log = setmetatable({
    debug = function () end,
    info = function () end,
    warn = function (...) __luals_host.log('warn', ...) end,
    error = function (...) __luals_host.log('error', ...) end,
}, {
    __index = function () return function () end end,
})

-- Upstream loads the optional native Tracy profiler from main.lua. Providers
-- call its global hooks unconditionally, so browser builds supply no-op hooks.
tracy = {
    ZoneBeginN = function () end,
    ZoneEnd = function () end,
}

local await = require 'await'
local timer = require 'timer'
local proto = require 'proto'
local json = require 'json'

local timedSleep = await.sleep
function await.sleep(seconds)
    if seconds <= 0 then
        return await.delay()
    end
    return timedSleep(seconds)
end

await.setErrorHandle(log.error)

local outgoing = {}
local function normalizeJsonNulls(value, seen)
    if type(value) ~= 'table' then
        return
    end
    seen = seen or {}
    if seen[value] then
        return
    end
    seen[value] = true
    for key, child in pairs(value) do
        if child == json.null then
            value[key] = nil
        elseif type(child) == 'table' then
            normalizeJsonNulls(child, seen)
        end
    end
end

function proto.send(message)
    -- JSON null is represented by LuaLS as a userdata sentinel. Hover and
    -- other requests may legitimately return it, so only inspect table results.
    local capabilities = type(message.result) == 'table'
        and message.result.capabilities
    if capabilities then
        capabilities.documentFormattingProvider = nil
        capabilities.documentRangeFormattingProvider = nil
        capabilities.documentOnTypeFormattingProvider = nil
    end
    normalizeJsonNulls(message)
    outgoing[#outgoing+1] = message
end

require 'jsonc'
require 'json-beautify'
-- Upstream service.lua initializes the complete VM before providers. Loading
-- provider.diagnostic first leaves only the partial vm.vm table available;
-- cleanup then depends on another feature having happened to load vm.node.
require 'vm'
require 'provider'

local function drain()
    for _ = 1, 10000 do
        timer.update()
        if not await.step() then
            break
        end
    end
    local result = outgoing
    outgoing = {}
    return result
end

function __luals_handle(message)
    if message.method then
        proto.doMethod(message)
        proto.applyMethodQueue()
    else
        proto.doResponse(message)
    end
    return drain()
end

function __luals_file_event(event, path)
    require 'filewatch'.emit(event, path)
    return drain()
end

function __luals_poll()
    return drain()
end

function __luals_status()
    return {
        methodQueue = #proto.methodQueue,
        delayQueue = #await.delayQueue,
        delayQueueIndex = await.delayQueueIndex,
        hasHover = proto.ability['textDocument/hover'] ~= nil,
        hasClearNodeCache = type(require('vm.vm').clearNodeCache) == 'function',
        clientReady = require 'client'.isReady(),
        workspaceReady = require 'workspace'.isAllReady(),
        timerClock = timer.clock(),
        monotonic = require 'bee.time'.monotonic(),
    }
end

return true
