package com.mlntcandy.cride;

import org.squiddev.cobalt.LuaTable;
import org.squiddev.cobalt.LuaThread;

import java.util.ArrayList;

public final class CrideLuaSession {
    public final LuaTable environment;
    public final ArrayList<String> output = new ArrayList<>();
    public LuaThread thread;
    public String filter;
    public String requestId;
    public boolean paused;

    public CrideLuaSession(LuaTable environment) {
        this.environment = environment;
    }
}
