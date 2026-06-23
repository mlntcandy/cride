package com.mlntcandy.cride;

import net.minecraft.core.BlockPos;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.entity.BlockEntity;

import java.util.ArrayList;
import java.util.List;

public final class DevelopmentPeripheralMenu extends AbstractContainerMenu {
    private final BlockPos pos;
    private final DevelopmentPeripheralBlockEntity modem;
    private final String initialName;
    private final boolean initiallyRegistered;
    private final String localPlayerName;
    private final List<String> registeredPlayerNames;

    public DevelopmentPeripheralMenu(int containerId, Inventory inventory, FriendlyByteBuf buffer) {
        super(CrideContent.DEVELOPMENT_MODEM_MENU.get(), containerId);
        pos = buffer.readBlockPos();
        initialName = buffer.readUtf(48);
        initiallyRegistered = buffer.readBoolean();
        localPlayerName = buffer.readUtf(64);
        var playerCount = buffer.readVarInt();
        var playerNames = new ArrayList<String>(playerCount);
        for (var index = 0; index < playerCount; index++) playerNames.add(buffer.readUtf(64));
        registeredPlayerNames = List.copyOf(playerNames);
        modem = null;
    }

    DevelopmentPeripheralMenu(int containerId, Inventory inventory, DevelopmentPeripheralBlockEntity modem) {
        super(CrideContent.DEVELOPMENT_MODEM_MENU.get(), containerId);
        this.pos = modem.getBlockPos();
        this.modem = modem;
        this.initialName = modem.getModemName();
        this.initiallyRegistered = modem.isRegistered(inventory.player.getUUID());
        this.localPlayerName = inventory.player.getGameProfile().getName();
        this.registeredPlayerNames = inventory.player instanceof net.minecraft.server.level.ServerPlayer serverPlayer
            ? modem.registeredPlayerNames(serverPlayer)
            : List.of();
    }

    public String initialName() {
        return initialName;
    }

    public boolean initiallyRegistered() {
        return initiallyRegistered;
    }

    public String localPlayerName() {
        return localPlayerName;
    }

    public List<String> registeredPlayerNames() {
        return registeredPlayerNames;
    }

    public DevelopmentPeripheralBlockEntity serverModem() {
        return modem;
    }

    @Override
    public boolean stillValid(Player player) {
        if (modem != null) return !modem.isRemoved() && player.distanceToSqr(
            pos.getX() + 0.5,
            pos.getY() + 0.5,
            pos.getZ() + 0.5
        ) <= 64.0;
        BlockEntity entity = player.level().getBlockEntity(pos);
        return entity instanceof DevelopmentPeripheralBlockEntity && player.distanceToSqr(
            pos.getX() + 0.5,
            pos.getY() + 0.5,
            pos.getZ() + 0.5
        ) <= 64.0;
    }

    @Override
    public ItemStack quickMoveStack(Player player, int index) {
        return ItemStack.EMPTY;
    }
}
