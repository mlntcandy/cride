package com.mlntcandy.cride;

import dan200.computercraft.shared.computer.core.ServerComputer;
import dan200.computercraft.shared.computer.core.ServerContext;
import dan200.computercraft.shared.computer.items.ServerComputerReference;
import dan200.computercraft.shared.computer.menu.ComputerMenu;
import dan200.computercraft.shared.pocket.items.PocketComputerItem;
import net.minecraft.server.level.ServerPlayer;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class DevelopmentLinks {
    private static final Map<UUID, DevelopmentPeripheralBlockEntity> LOADED_MODEMS = new ConcurrentHashMap<>();

    private DevelopmentLinks() {
    }

    public static void loaded(DevelopmentPeripheralBlockEntity modem) {
        LOADED_MODEMS.put(modem.getModemId(), modem);
    }

    public static void unloaded(DevelopmentPeripheralBlockEntity modem) {
        LOADED_MODEMS.remove(modem.getModemId(), modem);
    }

    public static AccessSnapshot discover(ServerPlayer player) {
        var computers = new LinkedHashMap<UUID, CrideFileSystems.Binding>();
        var open = new ArrayList<CrideFileSystems.Binding>();
        var inventory = new ArrayList<CrideFileSystems.Binding>();
        var modems = new ArrayList<ModemGroup>();

        if (player.containerMenu instanceof ComputerMenu menu && player.containerMenu.stillValid(player)) {
            add(CrideFileSystems.find(menu.getComputer()), open, computers);
        }

        var registry = ServerContext.get(player.server).registry();
        var playerInventory = player.getInventory();
        for (var slot = 0; slot < playerInventory.getContainerSize(); slot++) {
            var stack = playerInventory.getItem(slot);
            if (!(stack.getItem() instanceof PocketComputerItem)) continue;
            var computer = ServerComputerReference.get(stack, registry);
            if (computer == null || !computer.isOn()) continue;
            add(CrideFileSystems.find(computer), inventory, computers);
        }

        for (var modem : LOADED_MODEMS.values()) {
            if (!modem.isRegistered(player.getUUID())) continue;
            var attached = new ArrayList<CrideFileSystems.Binding>();
            for (var computerId : modem.peripheral().attachedComputerIds()) {
                add(CrideFileSystems.findByComputerId(player.server, computerId), attached, computers);
            }
            attached.sort(java.util.Comparator.comparing(CrideFileSystems.Binding::displayLabel));
            modems.add(new ModemGroup(modem.getModemId(), modem.getModemName(), attached));
        }
        modems.sort(java.util.Comparator.comparing(ModemGroup::name, String.CASE_INSENSITIVE_ORDER));
        return new AccessSnapshot(open, inventory, modems, computers);
    }

    private static void add(
        CrideFileSystems.Binding binding,
        Collection<CrideFileSystems.Binding> group,
        Map<UUID, CrideFileSystems.Binding> all
    ) {
        if (binding == null) return;
        if (group.stream().noneMatch(item -> item.instanceId().equals(binding.instanceId()))) group.add(binding);
        all.put(binding.instanceId(), binding);
    }

    public record ModemGroup(UUID id, String name, List<CrideFileSystems.Binding> computers) {
    }

    public record AccessSnapshot(
        List<CrideFileSystems.Binding> open,
        List<CrideFileSystems.Binding> inventory,
        List<ModemGroup> modems,
        Map<UUID, CrideFileSystems.Binding> all
    ) {
        public CrideFileSystems.Binding require(String instanceId) throws IllegalArgumentException {
            UUID id;
            try {
                id = UUID.fromString(instanceId);
            } catch (IllegalArgumentException error) {
                throw new IllegalArgumentException("Invalid computer identity.");
            }
            var binding = all.get(id);
            if (binding == null) throw new IllegalArgumentException("You no longer have access to this computer.");
            return binding;
        }
    }
}
