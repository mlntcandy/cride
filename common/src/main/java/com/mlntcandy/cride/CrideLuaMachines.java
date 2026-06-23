package com.mlntcandy.cride;

import dan200.computercraft.core.lua.ILuaMachine;
import dan200.computercraft.shared.computer.core.ServerComputer;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class CrideLuaMachines {
    private static final Map<UUID, CrideLuaMachineBridge> MACHINES = new ConcurrentHashMap<>();

    private CrideLuaMachines() {
    }

    public static void bind(ServerComputer computer, ILuaMachine machine) {
        if (machine instanceof CrideLuaMachineBridge bridge) {
            MACHINES.put(computer.getInstanceUUID(), bridge);
        }
    }

    public static CrideLuaMachineBridge get(UUID instanceId) {
        return MACHINES.get(instanceId);
    }

    public static void unbind(CrideLuaMachineBridge bridge) {
        MACHINES.values().removeIf(value -> value == bridge);
    }
}
