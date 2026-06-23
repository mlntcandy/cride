package com.mlntcandy.cride;

import dev.architectury.registry.menu.ExtendedMenuProvider;
import dev.architectury.registry.menu.MenuRegistry;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.StringTag;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import org.jetbrains.annotations.Nullable;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class DevelopmentPeripheralBlockEntity extends BlockEntity implements ExtendedMenuProvider {
    private UUID modemId = UUID.randomUUID();
    private String modemName = "Development Modem";
    private final Set<UUID> registeredPlayers = new HashSet<>();
    private final DevelopmentPeripheral peripheral = new DevelopmentPeripheral(this);

    public DevelopmentPeripheralBlockEntity(BlockPos pos, BlockState state) {
        super(CrideContent.DEVELOPMENT_MODEM_ENTITY.get(), pos, state);
    }

    public InteractionResult use(Player player) {
        if (level == null || level.isClientSide) return InteractionResult.SUCCESS;
        var serverPlayer = (ServerPlayer) player;
        MenuRegistry.openExtendedMenu(serverPlayer, this, buffer -> {
            buffer.writeBlockPos(worldPosition);
            buffer.writeUtf(modemName, 48);
            buffer.writeBoolean(isRegistered(serverPlayer.getUUID()));
            buffer.writeUtf(serverPlayer.getGameProfile().getName(), 64);
            var playerNames = registeredPlayerNames(serverPlayer);
            buffer.writeVarInt(playerNames.size());
            for (var playerName : playerNames) buffer.writeUtf(playerName, 64);
        });
        return InteractionResult.CONSUME;
    }

    public DevelopmentPeripheral peripheral() {
        return peripheral;
    }

    public UUID getModemId() {
        return modemId;
    }

    public String getModemName() {
        return modemName;
    }

    public boolean isRegistered(UUID playerId) {
        return registeredPlayers.contains(playerId);
    }

    public List<String> registeredPlayerNames(ServerPlayer viewer) {
        var profileCache = viewer.getServer().getProfileCache();
        return registeredPlayers.stream()
            .map(playerId -> profileCache.get(playerId).map(profile -> profile.getName()).orElse(playerId.toString()))
            .sorted(String.CASE_INSENSITIVE_ORDER)
            .toList();
    }

    public void updateRegistration(ServerPlayer player, String name, boolean registered) {
        modemName = sanitizeName(name);
        if (registered) registeredPlayers.add(player.getUUID());
        else registeredPlayers.remove(player.getUUID());
        setChanged();
    }

    @Override
    public void clearRemoved() {
        super.clearRemoved();
        if (level != null && !level.isClientSide) DevelopmentLinks.loaded(this);
    }

    @Override
    public void setRemoved() {
        if (level != null && !level.isClientSide) DevelopmentLinks.unloaded(this);
        super.setRemoved();
    }

    @Override
    protected void loadAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.loadAdditional(tag, registries);
        if (tag.hasUUID("ModemId")) modemId = tag.getUUID("ModemId");
        modemName = sanitizeName(tag.getString("Name"));
        registeredPlayers.clear();
        var players = tag.getList("RegisteredPlayers", 8);
        for (var index = 0; index < players.size(); index++) {
            try {
                registeredPlayers.add(UUID.fromString(players.getString(index)));
            } catch (IllegalArgumentException ignored) {
            }
        }
    }

    @Override
    protected void saveAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.saveAdditional(tag, registries);
        tag.putUUID("ModemId", modemId);
        tag.putString("Name", modemName);
        var players = new ListTag();
        for (var player : registeredPlayers) players.add(StringTag.valueOf(player.toString()));
        tag.put("RegisteredPlayers", players);
    }

    @Override
    public Component getDisplayName() {
        return Component.literal(modemName);
    }

    @Nullable
    @Override
    public AbstractContainerMenu createMenu(int containerId, Inventory inventory, Player player) {
        return new DevelopmentPeripheralMenu(containerId, inventory, this);
    }

    @Override
    public void saveExtraData(FriendlyByteBuf buffer) {
        buffer.writeBlockPos(worldPosition);
        buffer.writeUtf(modemName, 48);
        buffer.writeBoolean(false);
        buffer.writeUtf("", 64);
        buffer.writeVarInt(0);
    }

    private static String sanitizeName(String name) {
        var value = name == null ? "" : name.strip();
        if (value.isEmpty()) return "Development Modem";
        return value.length() > 48 ? value.substring(0, 48) : value;
    }
}
