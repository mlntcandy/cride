package com.mlntcandy.cride;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dan200.computercraft.core.filesystem.FileSystem;
import dan200.computercraft.shared.computer.menu.ComputerMenu;
import dev.architectury.networking.NetworkManager;
import dev.architectury.event.events.common.PlayerEvent;
import dev.architectury.utils.Env;
import dev.architectury.utils.EnvExecutor;
import net.minecraft.core.RegistryAccess;
import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.StandardOpenOption;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class CrideNetwork {
    private static final ResourceLocation REQUEST = ResourceLocation.fromNamespaceAndPath(Cride.MOD_ID, "rpc_c2s");
    private static final ResourceLocation RESPONSE = ResourceLocation.fromNamespaceAndPath(Cride.MOD_ID, "rpc_s2c");
    private static final ResourceLocation OPEN_EDITOR = ResourceLocation.fromNamespaceAndPath(Cride.MOD_ID, "open_editor_s2c");
    private static final ResourceLocation MODEM_UPDATE = ResourceLocation.fromNamespaceAndPath(Cride.MOD_ID, "modem_update_c2s");
    private static final ResourceLocation IDE_STATE = ResourceLocation.fromNamespaceAndPath(Cride.MOD_ID, "ide_state_c2s");
    private static final ResourceLocation FILESYSTEM_CHANGED = ResourceLocation.fromNamespaceAndPath(Cride.MOD_ID, "filesystem_changed_s2c");
    private static final Gson GSON = new Gson();
    private static final int MAX_MESSAGE = 1_048_576;
    private static final Set<UUID> ACTIVE_IDE_PLAYERS = ConcurrentHashMap.newKeySet();

    private CrideNetwork() {
    }

    @SuppressWarnings("removal")
    public static void init() {
        PlayerEvent.PLAYER_QUIT.register(player -> ACTIVE_IDE_PLAYERS.remove(player.getUUID()));
        NetworkManager.registerReceiver(NetworkManager.Side.C2S, REQUEST, (buffer, context) -> {
            var requestId = buffer.readUtf(64);
            var containerId = buffer.readVarInt();
            var method = buffer.readUtf(64);
            var params = buffer.readUtf(MAX_MESSAGE);
            context.queue(() -> handleRequest((ServerPlayer) context.getPlayer(), requestId, containerId, method, params));
        });
        NetworkManager.registerReceiver(NetworkManager.Side.C2S, MODEM_UPDATE, (buffer, context) -> {
            var containerId = buffer.readVarInt();
            var name = buffer.readUtf(48);
            var registered = buffer.readBoolean();
            context.queue(() -> handleModemUpdate((ServerPlayer) context.getPlayer(), containerId, name, registered));
        });
        NetworkManager.registerReceiver(NetworkManager.Side.C2S, IDE_STATE, (buffer, context) -> {
            var active = buffer.readBoolean();
            context.queue(() -> {
                var playerId = context.getPlayer().getUUID();
                if (active) ACTIVE_IDE_PLAYERS.add(playerId);
                else ACTIVE_IDE_PLAYERS.remove(playerId);
            });
        });
        EnvExecutor.runInEnv(Env.CLIENT, () -> () -> {
            NetworkManager.registerReceiver(NetworkManager.Side.S2C, RESPONSE, (buffer, context) -> {
                var requestId = buffer.readUtf(64);
                var ok = buffer.readBoolean();
                var payload = buffer.readUtf(MAX_MESSAGE);
                context.queue(() -> CrideClient.receive(requestId, ok, payload));
            });
            NetworkManager.registerReceiver(NetworkManager.Side.S2C, OPEN_EDITOR, (buffer, context) ->
                context.queue(CrideClient::openEditor)
            );
            NetworkManager.registerReceiver(NetworkManager.Side.S2C, FILESYSTEM_CHANGED, (buffer, context) -> {
                var computerId = buffer.readUtf(64);
                var revision = buffer.readVarLong();
                var operation = buffer.readUtf(16);
                var path = buffer.readUtf(1024);
                context.queue(() -> CrideClient.filesystemChanged(computerId, revision, operation, path));
            });
        });
    }

    @SuppressWarnings("removal")
    public static void sendRequest(RegistryAccess registryAccess, String requestId, int containerId, String method, String params) {
        var buffer = new RegistryFriendlyByteBuf(io.netty.buffer.Unpooled.buffer(), registryAccess);
        buffer.writeUtf(requestId, 64);
        buffer.writeVarInt(containerId);
        buffer.writeUtf(method, 64);
        buffer.writeUtf(params, MAX_MESSAGE);
        NetworkManager.sendToServer(REQUEST, buffer);
    }

    @SuppressWarnings("removal")
    public static void sendModemUpdate(RegistryAccess registryAccess, int containerId, String name, boolean registered) {
        var buffer = new RegistryFriendlyByteBuf(io.netty.buffer.Unpooled.buffer(), registryAccess);
        buffer.writeVarInt(containerId);
        buffer.writeUtf(name, 48);
        buffer.writeBoolean(registered);
        NetworkManager.sendToServer(MODEM_UPDATE, buffer);
    }

    @SuppressWarnings("removal")
    public static void sendIdeState(RegistryAccess registryAccess, boolean active) {
        var buffer = new RegistryFriendlyByteBuf(io.netty.buffer.Unpooled.buffer(), registryAccess);
        buffer.writeBoolean(active);
        NetworkManager.sendToServer(IDE_STATE, buffer);
    }

    @SuppressWarnings("removal")
    public static void publishFilesystemChanged(
        CrideFileSystems.Binding binding,
        long revision,
        String operation,
        String path
    ) {
        var server = binding.computer().getLevel().getServer();
        for (var player : server.getPlayerList().getPlayers()) {
            if (!ACTIVE_IDE_PLAYERS.contains(player.getUUID())) continue;
            if (!DevelopmentLinks.discover(player).all().containsKey(binding.instanceId())) continue;
            var buffer = new RegistryFriendlyByteBuf(io.netty.buffer.Unpooled.buffer(), player.registryAccess());
            buffer.writeUtf(binding.instanceId().toString(), 64);
            buffer.writeVarLong(revision);
            buffer.writeUtf(operation, 16);
            buffer.writeUtf(path, 1024);
            NetworkManager.sendToPlayer(player, FILESYSTEM_CHANGED, buffer);
        }
    }

    @SuppressWarnings("removal")
    public static void openEditor(ServerPlayer player) {
        var buffer = new RegistryFriendlyByteBuf(io.netty.buffer.Unpooled.buffer(), player.registryAccess());
        NetworkManager.sendToPlayer(player, OPEN_EDITOR, buffer);
    }

    private static void handleRequest(ServerPlayer player, String requestId, int containerId, String method, String paramsJson) {
        try {
            var params = JsonParser.parseString(paramsJson).getAsJsonObject();
            var access = DevelopmentLinks.discover(player);
            if (method.equals("computers")) {
                sendResponse(player, requestId, true, computers(access));
                return;
            }
            if (!params.has("computerId")) throw new RpcException("Missing computerId.");
            var binding = access.require(params.get("computerId").getAsString());
            if (CrideRepl.handle(player, requestId, binding, method, params)) return;
            sendResponse(player, requestId, true, execute(binding, method, params));
        } catch (Exception error) {
            Cride.LOGGER.debug("CRIDE RPC {} failed", method, error);
            sendResponse(player, requestId, false, error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage());
        }
    }

    private static JsonElement execute(CrideFileSystems.Binding binding, String method, JsonObject params) throws Exception {
        var fileSystem = binding.fileSystem();
        return switch (method) {
            case "list" -> list(fileSystem, path(params, "path"));
            case "stat" -> stat(binding, path(params, "path"));
            case "read" -> GSON.toJsonTree(read(fileSystem, path(params, "path")));
            case "write" -> {
                write(fileSystem, path(params, "path"), params.get("content").getAsString());
                yield new JsonObject();
            }
            case "mkdir" -> {
                fileSystem.makeDir(path(params, "path"));
                yield new JsonObject();
            }
            case "move" -> {
                fileSystem.move(path(params, "source"), path(params, "destination"));
                yield new JsonObject();
            }
            case "delete" -> {
                fileSystem.delete(path(params, "path"));
                yield new JsonObject();
            }
            default -> throw new RpcException("Unknown CRIDE method: " + method);
        };
    }

    private static JsonObject computer(CrideFileSystems.Binding binding) {
        var computer = new JsonObject();
        computer.addProperty("id", binding.instanceId().toString());
        computer.addProperty("label", binding.displayLabel());
        computer.addProperty("kind", binding.deviceKind().serializedName());
        computer.addProperty("advanced", binding.advanced());
        computer.addProperty("online", true);
        computer.addProperty("revision", binding.revision());
        return computer;
    }

    private static JsonObject computers(DevelopmentLinks.AccessSnapshot access) {
        var root = new JsonObject();
        var groups = new JsonArray();
        if (!access.open().isEmpty()) groups.add(group("open", "Open", access.open()));
        if (!access.inventory().isEmpty()) groups.add(group("inventory", "Inventory", access.inventory()));
        var modemRoot = new JsonObject();
        modemRoot.addProperty("id", "modems");
        modemRoot.addProperty("label", "Modems");
        var modemGroups = new JsonArray();
        for (var modem : access.modems()) {
            var modemGroup = group("modem:" + modem.id(), modem.name(), modem.computers());
            modemGroup.addProperty("emptyMessage", "No computers online");
            modemGroups.add(modemGroup);
        }
        if (!modemGroups.isEmpty()) {
            modemRoot.add("groups", modemGroups);
            groups.add(modemRoot);
        }
        root.add("groups", groups);
        return root;
    }

    private static JsonObject group(String id, String label, java.util.List<CrideFileSystems.Binding> bindings) {
        var group = new JsonObject();
        group.addProperty("id", id);
        group.addProperty("label", label);
        var computers = new JsonArray();
        for (var binding : bindings) computers.add(computer(binding));
        group.add("computers", computers);
        return group;
    }

    private static void handleModemUpdate(ServerPlayer player, int containerId, String name, boolean registered) {
        if (player.containerMenu.containerId != containerId) return;
        if (!(player.containerMenu instanceof DevelopmentPeripheralMenu menu)) return;
        if (!menu.stillValid(player) || menu.serverModem() == null) return;
        menu.serverModem().updateRegistration(player, name, registered);
    }

    private static JsonArray list(FileSystem fileSystem, String path) throws Exception {
        var result = new JsonArray();
        for (var name : fileSystem.list(path)) result.add(name);
        return result;
    }

    private static JsonObject stat(CrideFileSystems.Binding binding, String path) throws Exception {
        var fileSystem = binding.fileSystem();
        var result = new JsonObject();
        result.addProperty("exists", fileSystem.exists(path));
        if (result.get("exists").getAsBoolean()) {
            result.addProperty("directory", fileSystem.isDir(path));
            result.addProperty("writable", binding.isWritable(path));
            result.addProperty("mount", binding.isMount(path));
        }
        return result;
    }

    private static String read(FileSystem fileSystem, String path) throws Exception {
        try (var handle = fileSystem.openForRead(path); var output = new ByteArrayOutputStream()) {
            var channel = handle.get();
            var buffer = ByteBuffer.allocate(8192);
            while (channel.read(buffer) >= 0) {
                buffer.flip();
                output.write(buffer.array(), 0, buffer.remaining());
                buffer.clear();
                if (output.size() > MAX_MESSAGE) throw new RpcException("File is larger than CRIDE's 1 MiB limit.");
            }
            return output.toString(StandardCharsets.UTF_8);
        }
    }

    private static void write(FileSystem fileSystem, String path, String content) throws Exception {
        var bytes = content.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_MESSAGE) throw new RpcException("File is larger than CRIDE's 1 MiB limit.");
        try (var handle = fileSystem.openForWrite(path, Set.of(
            StandardOpenOption.WRITE,
            StandardOpenOption.CREATE,
            StandardOpenOption.TRUNCATE_EXISTING
        ))) {
            var buffer = ByteBuffer.wrap(bytes);
            while (buffer.hasRemaining()) handle.get().write(buffer);
        }
    }

    private static String path(JsonObject params, String name) throws RpcException {
        if (!params.has(name) || !params.get(name).isJsonPrimitive()) throw new RpcException("Missing " + name + ".");
        return FileSystem.sanitizePath(params.get(name).getAsString(), false);
    }

    @SuppressWarnings("removal")
    private static void sendResponse(ServerPlayer player, String requestId, boolean ok, Object payload) {
        var buffer = new RegistryFriendlyByteBuf(io.netty.buffer.Unpooled.buffer(), player.registryAccess());
        buffer.writeUtf(requestId, 64);
        buffer.writeBoolean(ok);
        buffer.writeUtf(payload instanceof String string ? string : GSON.toJson(payload), MAX_MESSAGE);
        NetworkManager.sendToPlayer(player, RESPONSE, buffer);
    }

    static void complete(ServerPlayer player, String requestId, boolean ok, String payload) {
        sendResponse(player, requestId, ok, payload);
    }

    private static final class RpcException extends Exception {
        private RpcException(String message) {
            super(message);
        }
    }
}
