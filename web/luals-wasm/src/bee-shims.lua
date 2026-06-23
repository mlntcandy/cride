local host = assert(__luals_host, "missing __luals_host")

local function normalize(value)
    local path = tostring(value or ''):gsub('\\', '/')
    local absolute = path:sub(1, 1) == '/'
    local parts = {}
    for part in path:gmatch('[^/]+') do
        if part == '..' then
            if #parts > 0 then
                parts[#parts] = nil
            end
        elseif part ~= '.' and part ~= '' then
            parts[#parts+1] = part
        end
    end
    return (absolute and '/' or '') .. table.concat(parts, '/')
end

local Path = {}
Path.__index = Path

function Path:string()
    return self.value
end

function Path:parent_path()
    local parent = self.value:match('^(.*)/[^/]*$')
    if not parent or parent == '' then
        parent = self.value:sub(1, 1) == '/' and '/' or '.'
    end
    return setmetatable({ value = parent }, Path)
end

function Path:filename()
    return setmetatable({ value = self.value:match('([^/]+)$') or '' }, Path)
end

function Path:stem()
    local name = self.value:match('([^/]+)$') or ''
    return setmetatable({ value = name:match('^(.*)%.[^.]*$') or name }, Path)
end

function Path:extension()
    return self.value:match('(%.[^./]*)$') or ''
end

function Path:is_relative()
    return self.value:sub(1, 1) ~= '/' and not self.value:match('^%a:/')
end

function Path:__tostring()
    return self.value
end

function Path:__div(child)
    return setmetatable({ value = normalize(self.value .. '/' .. tostring(child)) }, Path)
end

function Path:__eq(other)
    return getmetatable(other) == Path and self.value == other.value
end

local Status = {}
Status.__index = Status
function Status:type()
    return self.kind
end

local fs = {
    copy_options = { overwrite_existing = 1 },
}

function fs.path(value)
    if getmetatable(value) == Path then
        return value
    end
    return setmetatable({ value = normalize(value) }, Path)
end

function fs.absolute(path)
    path = fs.path(path)
    if path:is_relative() then
        return fs.path('/' .. path:string())
    end
    return path
end

function fs.exists(path)
    return host.fs_exists(tostring(path))
end

function fs.is_directory(path)
    return host.fs_is_directory(tostring(path))
end

function fs.symlink_status(path)
    return setmetatable({ kind = host.fs_type(tostring(path)) }, Status)
end

function fs.pairs(path)
    local entries = host.fs_list(tostring(path))
    local index = 0
    return function ()
        index = index + 1
        local value = entries[index]
        if value == nil then
            return nil
        end
        local result = fs.path(value)
        return result, fs.symlink_status(result)
    end
end

function fs.create_directories(path)
    return host.fs_mkdir(tostring(path))
end

function fs.remove(path)
    return host.fs_remove(tostring(path))
end

function fs.copy_file(source, target)
    return host.fs_copy(tostring(source), tostring(target))
end

package.preload['bee.filesystem'] = function () return fs end
package.preload['bee.platform'] = function () return { os = 'linux', OS = 'Linux', arch = 'wasm32' } end
package.preload['bee.time'] = function () return { time = host.wall_time, monotonic = host.monotonic_time } end
package.preload['bee.sys'] = function ()
    return {
        fullpath = function (path) return fs.absolute(path) end,
        exe_path = function () return fs.path('/luals/main.lua') end,
        dll_path = function () return fs.path('/luals') end,
    }
end
package.preload['bee.subprocess'] = function () return { get_id = function () return 1 end } end

-- Browser file changes are injected by the host rather than observed natively.
local filewatch = { _callbacks = {} }
function filewatch.watch() return function () end end
function filewatch.event(callback) filewatch._callbacks[#filewatch._callbacks+1] = callback end
function filewatch.update() end
function filewatch.emit(event, path)
    for _, callback in ipairs(filewatch._callbacks) do callback(event, path) end
end
package.preload['filewatch'] = function () return filewatch end

-- LuaLS normally delegates these jobs to bee.thread workers. In a Web Worker,
-- execute them synchronously in the same Lua state.
local pub = { allBraves = {} }
local abilities = {}
function pub.on(name, callback) abilities[name] = callback end
function pub.recruitBraves() end
function pub.step() end
function pub.task(name, params, callback)
    local result = pub.awaitTask(name, params)
    if callback then callback(result) end
    return true
end
function pub.awaitTask(name, params)
    if name == 'compile' then
        local parser = require 'parser'
        local state, err = parser.compile(params.text, params.mode, params.version, params.options)
        return { state = state, err = err }
    elseif name == 'loadFile' then
        return require 'utility'.loadFile(params)
    elseif name == 'timer' then
        return true
    elseif abilities[name] then
        return abilities[name](params)
    end
    return false
end
package.preload['pub'] = function () return pub end

package.preload['service.net'] = function ()
    return { update = function () end }
end

return {
    fs = fs,
    filewatch = filewatch,
}
