# CC:Tweaked type generator

`generate.mjs` converts the CC:Tweaked sources artifact selected by the mod's
`cc_tweaked_version` property into a LuaLS library. It generates LuaCATS stubs
for Java classes documented with `@cc.module` and methods exposed with
`@LuaFunction`. It also converts the LDoc comments and exported values in
`rom/apis/**/*.lua` into LuaCATS module declarations, extracts direct globals
such as `sleep` from `bios.lua`, and copies the remaining Lua ROM modules.

The Gradle task `:common:generateCcTweakedTypes` is the supported entry point.
Its output is written to `common/build/generated/ccTweakedTypes` and is packed
into the browser LuaLS asset bundle before the frontend is built.

This library describes base CC:Tweaked only. APIs supplied by other mods or by
the peripherals attached to a particular computer require runtime discovery.
