import { mkdir, readFile, readdir, rm, writeFile, copyFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'

const options = parseArguments(process.argv.slice(2))
const sources = resolve(required(options, 'sources'))
const output = resolve(required(options, 'output'))
const version = options.version ?? 'unknown'
const nativeWrapperApis = new Set([
  'rom/apis/command/commands.lua',
  'rom/apis/fs.lua',
  'rom/apis/http/http.lua',
  'rom/apis/peripheral.lua',
  'rom/apis/term.lua',
])

await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })

const javaFiles = (await walk(sources)).filter((path) => path.endsWith('.java'))
const classes = new Map()
for (const path of javaFiles) {
  const parsed = parseJavaSource(await readFile(path, 'utf8'), path)
  if (parsed) classes.set(parsed.name, parsed)
}

const javaModules = [...classes.values()]
  .filter((entry) => entry.module && !entry.module.includes('[kind='))
const luaApis = await parseLuaApis(sources)
const luaMethodsByModule = luaApis.methodsByModule
const luaFieldsByModule = luaApis.fieldsByModule
const bios = await parseBiosApis(sources)
for (const [name, methods] of bios.methodsByModule) {
  luaMethodsByModule.set(name, [...(luaMethodsByModule.get(name) ?? []), ...methods])
}
const modulesByName = new Map(javaModules.map((module) => [module.module, module]))
for (const module of luaMethodsByModule.keys()) {
  if (!modulesByName.has(module)) {
    modulesByName.set(module, { name: `LuaApi:${module}`, module, implementsLuaApi: true, methods: [] })
  }
}
for (const module of luaFieldsByModule.keys()) {
  if (!modulesByName.has(module)) {
    modulesByName.set(module, { name: `LuaApi:${module}`, module, implementsLuaApi: true, methods: [] })
  }
}
const modules = [...modulesByName.values()].sort((a, b) => a.module.localeCompare(b.module))

const generated = [
  '---@diagnostic disable: lowercase-global, duplicate-set-field',
  `-- Generated from CC:Tweaked ${version} sources. Do not edit.`,
  '',
]

let generatedMethodCount = 0
for (const module of modules) {
  const methods = deduplicateMethods([
    ...inheritedMethods(module, classes),
    ...(luaMethodsByModule.get(module.module) ?? []),
  ]).map((method) => specializeMethod(module.module, method))
  const fields = luaFieldsByModule.get(module.module) ?? []
  if (methods.length === 0 && fields.length === 0) continue
  generatedMethodCount += methods.length
  const isGlobal = module.implementsLuaApi
  const symbol = safeIdentifier(module.module)
  const className = `cc.${module.module.replaceAll(':', '.')}`

  const baseClass = module.module === 'colours' ? ' : cc.colors' : ''
  generated.push(`---@class ${className}${baseClass}`)
  const declaredFields = new Set()
  for (const field of fields) {
    declaredFields.add(field.name)
    generated.push(`---@field ${field.name} ${field.type}${field.description ? ` # ${field.description}` : ''}`)
  }
  for (const method of methods) {
    for (const name of method.names) {
      if (declaredFields.has(name)) continue
      declaredFields.add(name)
      generated.push(`---@field ${name} ${methodFunctionType(method)}`)
    }
  }
  if (isGlobal) {
    // Declare the actual global directly. LuaLS does not propagate members or
    // global completion reliably through `global = localBackingTable` aliases.
    generated.push(`---@type ${className}`)
    generated.push(`${symbol} = {}`)
  } else {
    generated.push(`---@type ${className}`)
    generated.push(`local ${symbol} = {}`)
  }
  generated.push('')

  for (const method of methods) {
    for (const description of method.description) generated.push(`---${description}`)
    for (const parameter of method.parameters) {
      generated.push(`---@param ${parameter.name}${parameter.optional ? '?' : ''} ${parameter.type}${parameter.description ? ` ${parameter.description}` : ''}`)
    }
    if (method.vararg) generated.push(`---@param ... ${method.vararg.type}${method.vararg.description ? ` ${method.vararg.description}` : ''}`)
    for (const result of method.returns) {
      generated.push(result.type === '...'
        ? `---@return ...${result.description ? ` # ${result.description}` : ''}`
        : `---@return ${result.type} ${result.name}${result.description ? ` # ${result.description}` : ''}`)
    }
    generated.push(`---@type ${methodFunctionType(method)}`)
    for (const name of method.names) {
      const argumentsList = method.parameters.map((parameter) => parameter.name)
      if (method.vararg) argumentsList.push('...')
      generated.push(`${symbol}.${name} = function(${argumentsList.join(', ')}) end`)
    }
    generated.push('')
  }
}

for (const globalFunction of bios.globals) emitGlobalFunction(generated, specializeGlobalFunction(globalFunction))
if (modulesByName.has('redstone')) {
  generated.push('---@type cc.redstone', 'rs = redstone', '')
}

function specializeMethod(moduleName, method) {
  if (moduleName === 'os' && method.names.some((name) => name === 'pullEvent' || name === 'pullEventRaw')) {
    return {
      ...method,
      parameters: [{ name: 'filter', type: 'string', optional: true, description: 'Only return events with this name.' }],
      returns: [{ type: '...', name: 'event', description: 'The event name and its arguments.' }],
    }
  }
  if (moduleName === 'os' && method.names.includes('version')) {
    return { ...method, parameters: [], vararg: null, returns: [{ type: 'string', name: 'version', description: 'The CraftOS version.' }] }
  }
  if (moduleName === 'peripheral' && method.names.includes('call')) {
    return {
      ...method,
      parameters: [
        { name: 'name', type: 'string', optional: false, description: 'The peripheral name or side.' },
        { name: 'method', type: 'string', optional: false, description: 'The method to invoke.' },
      ],
      vararg: { type: 'any', description: 'Arguments passed to the peripheral method.' },
      returns: [{ type: '...', name: 'results', description: 'Values returned by the peripheral method.' }],
    }
  }
  if (moduleName === 'peripheral' && method.names.includes('getNames')) {
    return { ...method, returns: [{ type: 'string[]', name: 'names', description: 'Names of attached peripherals.' }] }
  }
  if (moduleName === 'peripheral' && method.names.includes('wrap')) {
    return {
      ...method,
      parameters: [{ name: 'name', type: 'string', optional: false, description: 'The peripheral name or side.' }],
      returns: [{ type: 'table|nil', name: 'wrapped', description: 'The wrapped peripheral, or nil if absent.' }],
    }
  }
  if (moduleName === 'peripheral' && method.names.includes('find')) {
    return {
      ...method,
      parameters: [
        { name: 'type', type: 'string', optional: false, description: 'The peripheral type.' },
        { name: 'filter', type: 'function', optional: true, description: 'An optional filter callback.' },
      ],
      returns: [{ type: 'table', name: 'peripheral', description: 'A matching wrapped peripheral.' }],
    }
  }
  return method
}

function deduplicateMethods(methods) {
  const names = new Set()
  return methods.filter((method) => {
    const fresh = method.names.some((name) => !names.has(name))
    for (const name of method.names) names.add(name)
    return fresh
  })
}

function methodFunctionType(method) {
  const parameters = method.parameters.map((parameter) =>
    `${parameter.name}${parameter.optional ? '?' : ''}: ${parameter.type}`)
  if (method.vararg) parameters.push(`...: ${method.vararg.type}`)
  const returns = method.returns.map((result) => result.type).join(', ')
  return `fun(${parameters.join(', ')})${returns ? `: ${returns}` : ''}`
}

function emitGlobalFunction(target, method) {
  for (const description of method.description) target.push(`---${description}`)
  for (const parameter of method.parameters) {
    target.push(`---@param ${parameter.name}${parameter.optional ? '?' : ''} ${parameter.type}${parameter.description ? ` ${parameter.description}` : ''}`)
  }
  if (method.vararg) target.push(`---@param ... ${method.vararg.type}${method.vararg.description ? ` ${method.vararg.description}` : ''}`)
  for (const result of method.returns) {
    target.push(result.type === '...'
      ? `---@return ...${result.description ? ` # ${result.description}` : ''}`
      : `---@return ${result.type} ${result.name}${result.description ? ` # ${result.description}` : ''}`)
  }
  target.push(`---@type ${methodFunctionType(method)}`)
  const argumentsList = method.parameters.map((parameter) => parameter.name)
  if (method.vararg) argumentsList.push('...')
  target.push(`${method.names[0]} = function(${argumentsList.join(', ')}) end`, '')
}

function specializeGlobalFunction(method) {
  const name = method.names[0]
  if (name === 'sleep') return {
    ...method,
    parameters: [{ name: 'time', type: 'number', optional: true, description: 'Seconds to sleep for.' }],
    vararg: null,
    returns: [],
  }
  if (name === 'write') return {
    ...method,
    parameters: [{ name: 'text', type: 'string|number', optional: false, description: 'Text to write.' }],
    vararg: null,
    returns: [{ type: 'number', name: 'lines', description: 'The number of lines written.' }],
  }
  if (name === 'print') return {
    ...method, parameters: [], vararg: { type: 'any', description: 'Values to print.' },
    returns: [{ type: 'number', name: 'lines', description: 'The number of lines written.' }],
  }
  if (name === 'printError') return { ...method, parameters: [], vararg: { type: 'any', description: 'Values to print.' }, returns: [] }
  if (name === 'read') return {
    ...method,
    parameters: [
      { name: 'replaceChar', type: 'string', optional: true, description: 'Character used to mask input.' },
      { name: 'history', type: 'string[]', optional: true, description: 'Previous entries.' },
      { name: 'complete', type: 'function', optional: true, description: 'Completion callback.' },
      { name: 'default', type: 'string', optional: true, description: 'Initial text.' },
    ],
    vararg: null,
    returns: [{ type: 'string', name: 'input', description: 'The entered text.' }],
  }
  return method
}

const generatedJavaApis = `${generated.join('\n')}\n`
for (const requiredFunction of ['disk.isPresent', 'fs.open', 'http.request', 'peripheral.isPresent', 'peripheral.wrap', 'term.write', 'turtle.forward']) {
  if (!generatedJavaApis.includes(`${requiredFunction} = function(`)) throw new Error(`Required API ${requiredFunction} was not generated`)
}
if (!generatedJavaApis.includes('sleep = function(')) throw new Error('Required BIOS global sleep was not generated')
await writeFile(join(output, 'java-apis.lua'), generatedJavaApis)
await copyLuaTree(sources, output)
await writeFile(join(output, 'manifest.json'), `${JSON.stringify({
  format: 1,
  ccTweakedVersion: version,
  javaSources: javaFiles.length,
  modules: modules.length,
  generatedMethods: generatedMethodCount,
  generatedFields: [...luaFieldsByModule.values()].reduce((count, fields) => count + fields.length, 0),
  generatedGlobals: bios.globals.length,
}, null, 2)}\n`)

console.log(`Generated ${modules.length} CC:Tweaked modules and ${bios.globals.length} BIOS globals in ${output}`)

function parseJavaSource(source, path) {
  const declaration = /\/\*\*([\s\S]*?)\*\/\s*(?:@[\w.]+(?:\([^)]*\))?\s*)*public\s+(?:abstract\s+)?class\s+(\w+)(?:\s+extends\s+([\w.]+))?([^\{]*)\{/.exec(source)
  if (!declaration) return null
  const module = /@cc\.module(?:\s+\[[^\]]+\])?\s+([^\s*]+)/.exec(declaration[1])?.[1]
  const methods = []
  const methodPattern = /(?:\/\*\*([\s\S]*?)\*\/\s*)?@LuaFunction(?:\(([\s\S]*?)\))?\s*(?:@[\w.]+(?:\([^)]*\))?\s*)*(?:public|protected)\s+(?:final\s+|static\s+|synchronized\s+)*([\w.$<>\[\], ?@]+?)\s+(\w+)\s*\(([\s\S]*?)\)\s*(?:throws\s+[^\{]+)?\{/g
  for (const match of source.matchAll(methodPattern)) methods.push(parseMethod(match))
  return {
    name: declaration[2],
    parent: declaration[3]?.split('.').at(-1),
    implementsLuaApi: /\bimplements\b[^\{]*\bILuaAPI\b/.test(declaration[4]),
    module,
    methods,
    path,
  }
}

function parseMethod(match) {
  const docs = parseJavadoc(match[1])
  const annotation = match[2] ?? ''
  const rawJavaReturn = match[3]
  const javaReturn = cleanJavaType(rawJavaReturn)
  const javaName = match[4]
  const javaParameters = splitTopLevel(match[5]).map(parseJavaParameter).filter(Boolean)
  const ccParameters = docs.tags.filter((tag) => tag.name === 'tparam').map(parseCcParameter)
  const parameters = []
  let vararg = null

  if (ccParameters.length) {
    for (const parameter of ccParameters) {
      if (parameter.name === '...') vararg = parameter
      else parameters.push(parameter)
    }
  } else {
    for (const parameter of javaParameters) {
      if (isInjected(parameter.type)) {
        if (parameter.type.endsWith('IArguments')) vararg = { type: 'any', description: 'Additional arguments.' }
        continue
      }
      const documented = docs.tags.find((tag) => tag.name === 'param' && tag.value.startsWith(`${parameter.name} `))
      parameters.push({
        name: normalizeParameterName(parameter.name),
        type: luaType(parameter.type),
        optional: parameter.optional,
        description: cleanDocumentation(documented?.value.slice(parameter.name.length).trim() ?? ''),
      })
    }
  }

  const ccReturns = docs.tags.filter((tag) => tag.name === 'treturn').map(parseCcReturn)
  const javaReturnDoc = cleanDocumentation(docs.tags.find((tag) => tag.name === 'return')?.value ?? '')
  const returns = (ccReturns.length
    ? nameReturns(ccReturns)
    : javaReturn === 'void'
      ? []
      : [{ type: `${luaType(javaReturn)}${/@Nullable\b/.test(rawJavaReturn) ? '|nil' : ''}`, name: 'result', description: javaReturnDoc }])

  const explicitNames = [...annotation.matchAll(/"([^"]+)"/g)].map((item) => item[1])
  return {
    names: explicitNames.length ? explicitNames : [javaName],
    description: docs.description,
    parameters,
    vararg,
    returns,
  }
}

function parseJavadoc(comment) {
  if (!comment) return { description: [], tags: [] }
  const lines = comment.split(/\r?\n/).map((line) => line.replace(/^\s*\* ?/, '').trimEnd())
  const description = []
  const tags = []
  let current = null
  for (const line of lines) {
    const tag = /^@(?:cc\.)?(\w+)\s*(.*)$/.exec(line)
    if (tag) {
      current = { name: tag[1], value: tag[2].trim() }
      tags.push(current)
      continue
    }
    if (current && line) current.value += ` ${line.trim()}`
    else if (!current && line && !line.startsWith('<pre') && !line.startsWith('</pre')) description.push(cleanDocumentation(line))
  }
  return { description: description.filter(Boolean).slice(0, 8), tags }
}

function parseCcParameter(tag) {
  const value = tag.value.replace(/^\[[^\]]+\]\s*/, '')
  let rawType
  let remainder
  if (value.startsWith('{')) {
    const end = value.indexOf('}')
    if (end < 0) return { name: 'value', type: 'table', optional: /\bopt\b/.test(tag.value), description: cleanDocumentation(value) }
    rawType = value.slice(0, end + 1)
    remainder = value.slice(end + 1).trim()
  } else {
    const typeMatch = /^(\S+)\s+(.*)$/.exec(value)
    if (!typeMatch) return { name: 'value', type: 'any', optional: false, description: value }
    rawType = typeMatch[1]
    remainder = typeMatch[2]
  }
  const match = /^(\S+)\s*(.*)$/.exec(remainder)
  if (!match) return { name: 'value', type: luaDocType(rawType), optional: /\bopt\b/.test(tag.value), description: '' }
  const optional = /\bopt\b/.test(tag.value.slice(0, tag.value.indexOf(rawType))) || match[1].endsWith('?')
  return { name: normalizeParameterName(match[1].replace(/\?$/, '')), type: luaDocType(rawType), optional, description: cleanDocumentation(match[2]) }
}

function parseCcReturn(tag) {
  const value = tag.value.trim().replace(/^\[[^\]]+\]\s*/, '')
  if (value.startsWith('{')) {
    const end = value.indexOf('}')
    if (end >= 0) return { type: luaDocType(value.slice(0, end + 1)), description: cleanDocumentation(value.slice(end + 1)) }
  }
  const match = /^(\S+(?:\s*\|\s*\S+)*)\s*(.*)$/.exec(value)
  return { type: luaDocType(match?.[1] ?? 'any'), description: cleanDocumentation(match?.[2] ?? '') }
}

function nameReturns(returns) {
  const used = new Set()
  return returns.map((result, index) => {
    const description = result.description
    const candidates = [
      /^(?:The|This computer's) ([xyz]) position\b/i,
      /^The terminal's (width|height)\b/i,
      /^The (red|green|blue) channel\b/i,
      /^The response (code|message)\b/i,
      /^The (label|name|reason|output|position|value|message|handle|attributes|capacity)\b/i,
    ]
    let name
    for (const pattern of candidates) {
      const match = pattern.exec(description)
      if (match) {
        name = match[1].toLowerCase()
        break
      }
    }
    if (!name && result.type === 'boolean') name = 'success'
    if (!name) name = index === 0 ? 'result' : `result${index + 1}`
    const base = normalizeParameterName(name)
    name = base
    let suffix = 2
    while (used.has(name)) name = `${base}${suffix++}`
    used.add(name)
    return { ...result, name }
  })
}

function parseJavaParameter(value) {
  const cleaned = value.trim()
  if (!cleaned) return null
  const optional = /@Nullable\b/.test(cleaned) || /\bOptional(?:Int|Long|Double)?\b/.test(cleaned)
  const withoutAnnotations = cleaned.replace(/@[\w.]+(?:\([^)]*\))?\s*/g, '').replace(/\bfinal\s+/g, '').trim()
  const match = /^(.+?)\s+(\w+)$/.exec(withoutAnnotations)
  return match ? { type: cleanJavaType(match[1]), name: match[2], optional } : null
}

function inheritedMethods(entry, allClasses, seen = new Set()) {
  if (!entry || seen.has(entry.name)) return []
  seen.add(entry.name)
  return [...inheritedMethods(allClasses.get(entry.parent), allClasses, seen), ...entry.methods]
}

function luaType(javaType) {
  const type = cleanJavaType(javaType).replace(/^Optional(?:<(.+)>|Int|Long|Double)$/, '$1')
  if (/^(?:byte|short|int|long|float|double|Integer|Long|Double|Number)$/.test(type)) return 'number'
  if (/^(?:boolean|Boolean)$/.test(type)) return 'boolean'
  if (/^(?:String|String\[\]|LuaString)$/.test(type)) return 'string'
  if (/^(?:Map|HashMap|Table|LuaTable)(?:<.*>)?$/.test(type)) return 'table'
  if (/^(?:List|Collection|Set)(?:<(.+)>)?$/.test(type)) return `${luaType(RegExp.$1 || 'any')}[]`
  if (/^(?:void|Void)$/.test(type)) return 'nil'
  if (/^(?:Object|Object\[\]|MethodResult|Varargs|LuaValue)$/.test(type)) return 'any'
  return 'any'
}

function luaDocType(type) {
  const cleaned = type.replace(/[{}]/g, '').trim().replace(/\.\.\.$/, '[]')
  return cleaned.split('|').map((part) => {
    const value = part.trim()
    if (value === 'nil' || value === 'boolean' || value === 'number' || value === 'string' || value === 'table' || value === 'function' || value === 'any') return value
    if (value === 'integer') return 'integer'
    return value.includes('=') ? 'table' : value
  }).join('|')
}

function cleanJavaType(type) {
  return type.replace(/@[\w.]+(?:\([^)]*\))?\s*/g, '').replace(/\s*\[\s*]/g, '[]').replace(/\s+/g, ' ').trim()
}

function isInjected(type) {
  return /(?:ILuaContext|IArguments|IComputerAccess|ComputerSystem|LuaContext)$/.test(type)
}

function normalizeParameterName(name) {
  if (name === '...') return name
  const normalized = name.replace(/(?:Arg|A)$/, '').replace(/[^A-Za-z0-9_]/g, '')
  return /^(?:function|local|end|repeat|until|nil|true|false)$/.test(normalized) ? `${normalized}_` : normalized || 'value'
}

function safeIdentifier(module) {
  return module.replace(/.*\./, '').replace(/[^A-Za-z0-9_]/g, '_')
}

function cleanDocumentation(value) {
  return value
    .replace(/\{@code\s+([^}]+)}/g, '`$1`')
    .replace(/\{@link\s+[^}\s]+\s*([^}]*)}/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)]\[`?([^\]]+)`?]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitTopLevel(value) {
  const result = []
  let start = 0
  let depth = 0
  for (let index = 0; index < value.length; index++) {
    const character = value[index]
    if (character === '<' || character === '(' || character === '[') depth++
    else if (character === '>' || character === ')' || character === ']') depth--
    else if (character === ',' && depth === 0) {
      result.push(value.slice(start, index))
      start = index + 1
    }
  }
  result.push(value.slice(start))
  return result
}

async function copyLuaTree(root, destination) {
  const luaRoot = join(root, 'data', 'computercraft', 'lua')
  for (const source of (await walk(luaRoot)).filter((path) => path.endsWith('.lua'))) {
    const sourceRelative = relative(luaRoot, source).replaceAll('\\', '/')
    if (sourceRelative.startsWith('rom/apis/')) continue
    const target = join(destination, 'rom', sourceRelative)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(source, target)
  }
}

async function parseLuaApis(root) {
  const luaRoot = join(root, 'data', 'computercraft', 'lua')
  const methodsByModule = new Map()
  const fieldsByModule = new Map()
  const apiRoot = join(luaRoot, 'rom', 'apis')
  for (const path of (await walk(apiRoot)).filter((entry) => entry.endsWith('.lua')).sort()) {
    const source = await readFile(path, 'utf8')
    const sourceRelative = relative(luaRoot, path).replaceAll('\\', '/')
    const moduleName = /@module(?:\[[^\]]+\])?\s+([\w.]+)/.exec(source)?.[1]
      ?? (sourceRelative.includes('/command/')
        ? 'commands'
        : sourceRelative.includes('/http/')
          ? 'http'
          : sourceRelative.split('/').at(-1).replace(/\.lua$/, ''))
    const methods = methodsByModule.get(moduleName) ?? []
    methodsByModule.set(moduleName, methods)
    for (const match of source.matchAll(/^function\s+(?:([A-Za-z_]\w*)\.)?([A-Za-z_]\w*)\s*\(([^)]*)\)/gm)) {
      const qualifier = match[1]
      if (qualifier && qualifier !== moduleName && qualifier !== safeIdentifier(moduleName)) continue
      const names = [match[2]]
      if (methods.some((method) => method.names.includes(names[0]))) continue
      methods.push(parseLuaFunction(names, match[3], luaCommentBefore(source, match.index)))
    }
    const fields = fieldsByModule.get(moduleName) ?? []
    fieldsByModule.set(moduleName, fields)
    for (const match of source.matchAll(/^(?:([A-Za-z_]\w*)\.)?([A-Za-z_]\w*)\s*=\s*([^\r\n]+)/gm)) {
      if (match[1] && match[1] !== moduleName && match[1] !== safeIdentifier(moduleName)) continue
      const name = match[2]
      if (methods.some((method) => method.names.includes(name)) || fields.some((field) => field.name === name)) continue
      const type = moduleName === 'colours' && (name === 'grey' || name === 'lightGrey') ? 'number' : luaValueType(match[3])
      if (!type) continue
      fields.push({ name, type, description: luaFieldDescription(luaCommentBefore(source, match.index)) })
    }
  }
  return { methodsByModule, fieldsByModule }
}

async function parseBiosApis(root) {
  const path = join(root, 'data', 'computercraft', 'lua', 'bios.lua')
  const source = await readFile(path, 'utf8')
  const methodsByModule = new Map()
  const globals = []
  for (const match of source.matchAll(/^function\s+(?:([A-Za-z_]\w*)\.)?([A-Za-z_]\w*)\s*\(([^)]*)\)/gm)) {
    const method = parseLuaFunction([match[2]], match[3], luaCommentBefore(source, match.index))
    if (match[1]) {
      const methods = methodsByModule.get(match[1]) ?? []
      methodsByModule.set(match[1], methods)
      methods.push(method)
    } else {
      globals.push(method)
    }
  }
  return { methodsByModule, globals }
}

function parseLuaFunction(names, rawArguments, comment) {
  const docs = parseLuaDocumentation(comment)
  const documentedParameters = docs.tags.filter((tag) => tag.name === 'tparam').map(parseCcParameter)
  const plainParameters = docs.tags.filter((tag) => tag.name === 'param').map((tag) => {
    const match = /^(\S+)\s*(.*)$/.exec(tag.value)
    return { name: normalizeParameterName(match?.[1] ?? 'value'), type: 'any', optional: false, description: cleanDocumentation(match?.[2] ?? '') }
  })
  const rawParameters = rawArguments.split(',').map((value) => value.trim()).filter(Boolean)
  const hasVararg = rawParameters.includes('...') || documentedParameters.some((parameter) => parameter.name === '...')
  const allDocumented = [...documentedParameters, ...plainParameters]
  const parameters = rawParameters.filter((value) => value !== '...').map((value) => {
    const name = normalizeLuaParameterName(value)
    return allDocumented.find((parameter) => canonicalName(parameter.name) === canonicalName(name))
      ?? { name, type: 'any', optional: false, description: '' }
  })
  const documentedReturns = docs.tags.filter((tag) => tag.name === 'treturn').map(parseCcReturn)
  return {
    names,
    description: docs.description,
    parameters,
    vararg: hasVararg ? documentedParameters.find((parameter) => parameter.name === '...') ?? { type: 'any', description: '' } : null,
    returns: documentedReturns.length ? nameReturns(documentedReturns) : [{ type: 'any', name: 'result', description: '' }],
  }
}

function luaValueType(value) {
  const cleaned = value.trim()
  if (/^(?:0x[\dA-Fa-f]+|[-+]?\d+(?:\.\d+)?)\b/.test(cleaned)) return 'number'
  if (/^['"]/.test(cleaned)) return 'string'
  if (/^(?:true|false)\b/.test(cleaned)) return 'boolean'
  if (/^\{/.test(cleaned)) return 'table'
  if (/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/.test(cleaned)) return 'any'
  return null
}

function luaFieldDescription(comment) {
  return parseLuaDocumentation(comment).description.join(' ')
}

function canonicalName(name) {
  return name.replace(/_/g, '').toLowerCase()
}

function parseLuaDocumentation(comment) {
  if (!comment) return { description: [], tags: [] }
  const normalized = comment
    .replace(/^\s*--\[\[-?\s?/gm, '')
    .replace(/\]\]\s*$/gm, '')
    .replace(/^\s*---?\s?/gm, '')
    .replace(/@(tparam|treturn)(\[[^\]]+\])/g, '@$1 $2')
  return parseJavadoc(normalized)
}

function luaCommentBefore(source, index) {
  const before = source.slice(0, index)
  const lines = before.split(/\r?\n/)
  while (lines.length && !lines.at(-1).trim()) lines.pop()
  const comments = []
  while (lines.length && /^\s*--/.test(lines.at(-1))) comments.unshift(lines.pop())
  if (comments.length) return comments.join('\n')
  if (lines.at(-1)?.trim() === ']]') {
    const end = lines.length
    let start = end - 1
    while (start >= 0 && !/^\s*--\[\[/.test(lines[start])) start--
    if (start >= 0) return lines.slice(start, end).join('\n')
  }
  return ''
}

function normalizeLuaParameterName(name) {
  const withoutPrefix = name.replace(/^_?[sntbfo](?=[A-Z])/, '')
  return normalizeParameterName(withoutPrefix.charAt(0).toLowerCase() + withoutPrefix.slice(1))
}

async function walk(directory) {
  const result = []
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return result
    throw error
  }
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) result.push(...await walk(path))
    else if (entry.isFile()) result.push(path)
  }
  return result
}

function parseArguments(arguments_) {
  const result = {}
  for (let index = 0; index < arguments_.length; index += 2) result[arguments_[index].replace(/^--/, '')] = arguments_[index + 1]
  return result
}

function required(values, key) {
  if (!values[key]) throw new Error(`Missing --${key}`)
  return values[key]
}
