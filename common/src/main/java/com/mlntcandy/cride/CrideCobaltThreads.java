package com.mlntcandy.cride;

import org.squiddev.cobalt.LuaState;
import org.squiddev.cobalt.LuaThread;

import java.lang.reflect.Field;

public final class CrideCobaltThreads {
    private static final Field CURRENT_THREAD;

    static {
        try {
            CURRENT_THREAD = LuaState.class.getDeclaredField("currentThread");
            CURRENT_THREAD.setAccessible(true);
        } catch (ReflectiveOperationException error) {
            throw new ExceptionInInitializerError(error);
        }
    }

    private CrideCobaltThreads() {
    }

    public static void restore(LuaState state, LuaThread thread) {
        try {
            CURRENT_THREAD.set(state, thread);
        } catch (IllegalAccessException error) {
            throw new IllegalStateException("Could not restore Cobalt's active Lua thread.", error);
        }
    }
}
