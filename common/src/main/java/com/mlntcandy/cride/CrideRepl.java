package com.mlntcandy.cride;

import com.google.gson.JsonObject;
import net.minecraft.server.level.ServerPlayer;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class CrideRepl {
    private static final Map<UUID, Session> SESSIONS = new ConcurrentHashMap<>();
    private static final Map<String, Pending> PENDING = new ConcurrentHashMap<>();

    private CrideRepl() {
    }

    public static boolean handle(
        ServerPlayer player,
        String requestId,
        CrideFileSystems.Binding binding,
        String method,
        JsonObject params
    ) {
        if (!method.startsWith("repl.")) return false;
        switch (method) {
            case "repl.open" -> {
                var machine = requireMachine(binding);
                var sessionId = UUID.randomUUID();
                SESSIONS.put(sessionId, new Session(player.getUUID(), binding.instanceId(), binding.computerId()));
                PENDING.put(requestId, new Pending(player, binding.computerId(), sessionId));
                machine.cride$open(sessionId, requestId);
                binding.computer().queueEvent("cride_session_tick");
            }
            case "repl.exec" -> {
                var sessionId = UUID.fromString(params.get("sessionId").getAsString());
                var session = require(player, binding, sessionId);
                var machine = requireMachine(binding);
                PENDING.put(requestId, new Pending(player, session.computerId(), sessionId));
                machine.cride$execute(sessionId, requestId, params.get("code").getAsString());
                binding.computer().queueEvent("cride_session_tick");
            }
            case "repl.close" -> {
                var sessionId = UUID.fromString(params.get("sessionId").getAsString());
                require(player, binding, sessionId);
                SESSIONS.remove(sessionId);
                var machine = CrideLuaMachines.get(binding.instanceId());
                if (machine != null) {
                    machine.cride$close(sessionId);
                    binding.computer().queueEvent("cride_session_tick");
                }
                CrideNetwork.complete(player, requestId, true, "{}");
            }
            default -> throw new IllegalArgumentException("Unknown REPL method.");
        }
        return true;
    }

    public static void completeDirect(String requestId, boolean ok, String payload) {
        var pending = PENDING.remove(requestId);
        if (pending == null) return;
        var server = pending.player().getServer();
        if (server == null) return;
        server.execute(() -> {
            if (server.getPlayerList().getPlayer(pending.player().getUUID()) != pending.player()) return;
            CrideNetwork.complete(pending.player(), requestId, ok, payload);
        });
    }

    private static CrideLuaMachineBridge requireMachine(CrideFileSystems.Binding binding) {
        var machine = CrideLuaMachines.get(binding.instanceId());
        if (machine == null) throw new IllegalArgumentException("Computer is not running a Lua VM.");
        return machine;
    }

    private static Session require(ServerPlayer player, CrideFileSystems.Binding binding, UUID id) {
        var session = SESSIONS.get(id);
        if (session == null || !session.playerId().equals(player.getUUID()) ||
            !session.computerInstance().equals(binding.instanceId())) {
            throw new IllegalArgumentException("REPL session is no longer available.");
        }
        return session;
    }

    private record Session(UUID playerId, UUID computerInstance, int computerId) {
    }

    private record Pending(ServerPlayer player, int computerId, UUID sessionId) {
    }
}
