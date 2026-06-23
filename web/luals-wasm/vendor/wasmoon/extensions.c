#include "lua.h"
#include "lauxlib.h"

int luaopen_lpeglabel(lua_State *L);

void wasmoon_open_lpeglabel(lua_State *L) {
    luaL_requiref(L, "lpeglabel", luaopen_lpeglabel, 0);
    lua_pop(L, 1);
}
