package com.mlntcandy.cride;

import com.google.gson.JsonObject;
import dev.architectury.event.events.client.ClientTickEvent;
import net.minecraft.client.Minecraft;
import net.minecraft.Util;

import java.net.URI;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class CrideClient {
    private static final Map<String, PendingRequest> PENDING = new ConcurrentHashMap<>();
    private static final Set<IntegratedWebServer.WebSocketConnection> SUBSCRIBERS = ConcurrentHashMap.newKeySet();
    private static IntegratedWebServer webServer;
    private static boolean initialized;
    private static boolean eventsInitialized;
    private static Boolean lastPaused;
    private static Object lastGameConnection;
    private static Boolean lastServerSubscription;

    private CrideClient() {
    }

    public static synchronized void init() {
        if (eventsInitialized) return;
        eventsInitialized = true;
        ClientTickEvent.CLIENT_POST.register(CrideClient::tick);
    }

    public static synchronized void openEditor() {
        if (!initialized) {
            webServer = new IntegratedWebServer(CrideClient::request, new IntegratedWebServer.ConnectionListener() {
                @Override
                public void opened(IntegratedWebServer.WebSocketConnection connection) {
                }

                @Override
                public void closed(IntegratedWebServer.WebSocketConnection connection) {
                    if (SUBSCRIBERS.remove(connection)) Minecraft.getInstance().execute(CrideClient::syncServerSubscription);
                }
            });
            try {
                webServer.start();
                initialized = true;
            } catch (Exception error) {
                Cride.LOGGER.error("Could not start the CRIDE editor", error);
                var player = Minecraft.getInstance().player;
                if (player != null) player.displayClientMessage(
                    net.minecraft.network.chat.Component.literal("Could not start CRIDE: " + error.getMessage()),
                    false
                );
                return;
            }
        }
        Util.getPlatform().openUri(URI.create("http://127.0.0.1:" + IntegratedWebServer.PORT + "/"));
    }

    private static void request(IntegratedWebServer.WebSocketConnection connection, String browserRequestId, String method, String params) {
        var minecraft = Minecraft.getInstance();
        minecraft.execute(() -> {
            if (method.equals("events.subscribe")) {
                SUBSCRIBERS.add(connection);
                syncServerSubscription();
                connection.respond(browserRequestId, true, "{\"paused\":" + minecraft.isPaused() + "}");
                return;
            }
            if (method.equals("client.status")) {
                connection.respond(browserRequestId, true, "{\"paused\":" + minecraft.isPaused() + "}");
                return;
            }
            var player = minecraft.player;
            if (player == null) {
                connection.respond(browserRequestId, false, "Join a Minecraft world first.");
                return;
            }
            var requestId = UUID.randomUUID().toString();
            PENDING.put(requestId, new PendingRequest(connection, browserRequestId));
            if (minecraft.level == null) {
                PENDING.remove(requestId);
                connection.respond(browserRequestId, false, "Join a Minecraft world first.");
                return;
            }
            CrideNetwork.sendRequest(
                minecraft.level.registryAccess(), requestId, player.containerMenu.containerId, method, params
            );
        });
    }

    public static void receive(String requestId, boolean ok, String payload) {
        var pending = PENDING.remove(requestId);
        if (pending != null) pending.connection().respond(pending.browserRequestId(), ok, payload);
    }

    public static void filesystemChanged(String computerId, long revision, String operation, String path) {
        var data = new JsonObject();
        data.addProperty("computerId", computerId);
        data.addProperty("revision", revision);
        data.addProperty("operation", operation);
        data.addProperty("path", path.isEmpty() ? "/" : "/" + path);
        publish("filesystem.changed", data);
    }

    private static void tick(Minecraft minecraft) {
        if (SUBSCRIBERS.isEmpty()) {
            lastPaused = null;
        } else {
            var paused = minecraft.isPaused();
            if (!Objects.equals(lastPaused, paused)) {
                lastPaused = paused;
                var data = new JsonObject();
                data.addProperty("paused", paused);
                publish("client.paused", data);
            }
        }
        syncServerSubscription();
    }

    private static void syncServerSubscription() {
        var minecraft = Minecraft.getInstance();
        var gameConnection = minecraft.getConnection();
        if (gameConnection == null || minecraft.level == null) {
            lastGameConnection = null;
            lastServerSubscription = null;
            return;
        }
        if (gameConnection != lastGameConnection) {
            lastGameConnection = gameConnection;
            lastServerSubscription = null;
        }
        var active = !SUBSCRIBERS.isEmpty();
        if (Objects.equals(lastServerSubscription, active)) return;
        CrideNetwork.sendIdeState(minecraft.level.registryAccess(), active);
        lastServerSubscription = active;
    }

    private static void publish(String event, JsonObject data) {
        for (var subscriber : SUBSCRIBERS) subscriber.sendEvent(event, data);
    }

    private record PendingRequest(IntegratedWebServer.WebSocketConnection connection, String browserRequestId) {
    }
}
