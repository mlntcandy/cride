package com.mlntcandy.cride;

import dan200.computercraft.api.lua.LuaFunction;
import dan200.computercraft.api.peripheral.IComputerAccess;
import dan200.computercraft.api.peripheral.IPeripheral;

import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Set;

public final class DevelopmentPeripheral implements IPeripheral {
    private final DevelopmentPeripheralBlockEntity owner;
    private final Set<IComputerAccess> computers = Collections.synchronizedSet(
        Collections.newSetFromMap(new IdentityHashMap<>())
    );

    DevelopmentPeripheral(DevelopmentPeripheralBlockEntity owner) {
        this.owner = owner;
    }

    @Override
    public String getType() {
        return "cride_development_modem";
    }

    @Override
    public void attach(IComputerAccess computer) {
        computers.add(computer);
    }

    @Override
    public void detach(IComputerAccess computer) {
        computers.remove(computer);
    }

    public Set<Integer> attachedComputerIds() {
        synchronized (computers) {
            var result = new java.util.HashSet<Integer>();
            for (var computer : computers) result.add(computer.getID());
            return result;
        }
    }

    @LuaFunction
    public String getName() {
        return owner.getModemName();
    }

    @Override
    public Object getTarget() {
        return owner;
    }

    @Override
    public boolean equals(IPeripheral other) {
        return other instanceof DevelopmentPeripheral peripheral && peripheral.owner == owner;
    }
}
