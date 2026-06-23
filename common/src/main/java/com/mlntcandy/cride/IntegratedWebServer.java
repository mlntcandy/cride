package com.mlntcandy.cride;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonParser;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class IntegratedWebServer {
    public static final int PORT = 6174;
    private static final String WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final int MAX_HEADER = 16 * 1024;
    private static final int MAX_FRAME = 2 * 1024 * 1024;
    private static final int CLOSE_PROTOCOL_ERROR = 1002;
    private static final int CLOSE_MESSAGE_TOO_BIG = 1009;
    private static final Gson GSON = new Gson();

    private final RequestHandler requestHandler;
    private final ConnectionListener connectionListener;
    private final ExecutorService connections = Executors.newThreadPerTaskExecutor(
        Thread.ofVirtual().name("cride-http-", 0).factory()
    );
    private ServerSocket server;

    public IntegratedWebServer(RequestHandler requestHandler, ConnectionListener connectionListener) {
        this.requestHandler = requestHandler;
        this.connectionListener = connectionListener;
    }

    public synchronized void start() throws IOException {
        if (server != null && !server.isClosed()) return;
        server = new ServerSocket(PORT, 16, InetAddress.getLoopbackAddress());
        var thread = Thread.ofPlatform().daemon().name("cride-http-listener").unstarted(() -> listen(server));
        thread.start();
        Cride.LOGGER.info("CRIDE editor is available at http://127.0.0.1:{}/", PORT);
    }

    private void listen(ServerSocket server) {
        try (server) {
            while (!server.isClosed()) {
                var socket = server.accept();
                connections.submit(() -> accept(socket));
            }
        } catch (IOException error) {
            if (!server.isClosed()) Cride.LOGGER.error("CRIDE's editor server stopped unexpectedly", error);
        }
    }

    private void accept(Socket socket) {
        try (socket; var input = new BufferedInputStream(socket.getInputStream()); var output = new BufferedOutputStream(socket.getOutputStream())) {
            var request = readRequest(input);
            if (request == null) return;
            if (request.path().equals("/api") && "websocket".equalsIgnoreCase(request.headers().get("upgrade"))) {
                upgradeWebSocket(socket, input, output, request);
            } else {
                serveStatic(output, request.path());
            }
        } catch (Exception error) {
            if (error instanceof WebSocketProtocolException) {
                Cride.LOGGER.warn("CRIDE WebSocket connection rejected an invalid frame: {}", error.getMessage());
                Cride.LOGGER.debug("CRIDE WebSocket protocol failure", error);
            } else {
                Cride.LOGGER.debug("CRIDE HTTP connection closed", error);
            }
        }
    }

    private void serveStatic(BufferedOutputStream output, String rawPath) throws IOException {
        var query = rawPath.indexOf('?');
        var path = URLDecoder.decode(query < 0 ? rawPath : rawPath.substring(0, query), StandardCharsets.UTF_8);
        if (path.equals("/")) path = "/index.html";
        if (path.contains("..") || path.indexOf('\0') >= 0) {
            writeHttp(output, 400, "text/plain; charset=utf-8", "Bad request".getBytes(StandardCharsets.UTF_8));
            return;
        }
        var resource = "cride/web" + path;
        try (var stream = IntegratedWebServer.class.getClassLoader().getResourceAsStream(resource)) {
            if (stream == null) {
                writeHttp(output, 404, "text/plain; charset=utf-8", "Not found".getBytes(StandardCharsets.UTF_8));
                return;
            }
            writeHttp(output, 200, contentType(path), stream.readAllBytes());
        }
    }

    private void upgradeWebSocket(
        Socket socket,
        BufferedInputStream input,
        BufferedOutputStream output,
        HttpRequest request
    ) throws Exception {
        var key = request.headers().get("sec-websocket-key");
        if (key == null) {
            writeHttp(output, 400, "text/plain; charset=utf-8", "Missing WebSocket key".getBytes(StandardCharsets.UTF_8));
            return;
        }
        var digest = MessageDigest.getInstance("SHA-1").digest((key + WEBSOCKET_GUID).getBytes(StandardCharsets.US_ASCII));
        var accept = Base64.getEncoder().encodeToString(digest);
        output.write(("HTTP/1.1 101 Switching Protocols\r\n"
            + "Upgrade: websocket\r\n"
            + "Connection: Upgrade\r\n"
            + "Sec-WebSocket-Accept: " + accept + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        output.flush();

        var connection = new WebSocketConnection(socket, output);
        ByteArrayOutputStream fragmentedMessage = null;
        connectionListener.opened(connection);
        try {
            while (!socket.isClosed()) {
                var frame = readFrame(input);
                switch (frame.opcode()) {
                    case 0 -> {
                        if (fragmentedMessage == null) throw new WebSocketProtocolException("Unexpected continuation frame");
                        appendFragment(fragmentedMessage, frame.payload());
                        if (frame.fin()) {
                            handleMessage(connection, fragmentedMessage.toString(StandardCharsets.UTF_8));
                            fragmentedMessage = null;
                        }
                    }
                    case 1 -> {
                        if (fragmentedMessage != null) throw new WebSocketProtocolException("New message before fragmented message completed");
                        if (frame.fin()) {
                            handleMessage(connection, new String(frame.payload(), StandardCharsets.UTF_8));
                        } else {
                            fragmentedMessage = new ByteArrayOutputStream(frame.payload().length);
                            appendFragment(fragmentedMessage, frame.payload());
                        }
                    }
                    case 2 -> throw new WebSocketProtocolException("Binary messages are not supported");
                    case 8 -> {
                        connection.sendFrame(8, frame.payload());
                        return;
                    }
                    case 9 -> connection.sendFrame(10, frame.payload());
                    case 10 -> {
                        // Pong frames do not require a response.
                    }
                    default -> throw new WebSocketProtocolException("Unsupported WebSocket opcode " + frame.opcode());
                }
            }
        } catch (WebSocketProtocolException error) {
            connection.sendClose(error.closeCode(), error.getMessage());
            throw error;
        } finally {
            connectionListener.closed(connection);
        }
    }

    private static void appendFragment(ByteArrayOutputStream message, byte[] payload) throws WebSocketProtocolException {
        if ((long) message.size() + payload.length > MAX_FRAME) {
            throw new WebSocketProtocolException(CLOSE_MESSAGE_TOO_BIG, "WebSocket message is too large");
        }
        message.writeBytes(payload);
    }

    private void handleMessage(WebSocketConnection connection, String message) {
        try {
            var request = JsonParser.parseString(message).getAsJsonObject();
            var id = request.get("id").getAsString();
            var method = request.get("method").getAsString();
            var params = request.has("params") ? request.get("params").toString() : "{}";
            requestHandler.handle(connection, id, method, params);
        } catch (Exception error) {
            connection.respond("", false, "Invalid CRIDE request: " + error.getMessage());
        }
    }

    private static HttpRequest readRequest(InputStream input) throws IOException {
        var bytes = new ByteArrayOutputStream();
        var matched = 0;
        while (bytes.size() < MAX_HEADER) {
            var next = input.read();
            if (next < 0) return null;
            bytes.write(next);
            matched = switch (matched) {
                case 0 -> next == '\r' ? 1 : 0;
                case 1 -> next == '\n' ? 2 : 0;
                case 2 -> next == '\r' ? 3 : 0;
                case 3 -> next == '\n' ? 4 : 0;
                default -> matched;
            };
            if (matched == 4) break;
        }
        if (matched != 4) throw new IOException("HTTP header is too large");
        var lines = bytes.toString(StandardCharsets.US_ASCII).split("\r\n");
        var requestLine = lines[0].split(" ");
        if (requestLine.length < 2 || !requestLine[0].equals("GET")) throw new IOException("Only GET is supported");
        var headers = new HashMap<String, String>();
        for (var index = 1; index < lines.length; index++) {
            var separator = lines[index].indexOf(':');
            if (separator > 0) headers.put(
                lines[index].substring(0, separator).trim().toLowerCase(Locale.ROOT),
                lines[index].substring(separator + 1).trim()
            );
        }
        return new HttpRequest(requestLine[1], headers);
    }

    static WebSocketFrame readFrame(InputStream input) throws IOException {
        var first = input.read();
        var second = input.read();
        if (first < 0 || second < 0) throw new EOFException();
        var fin = (first & 0x80) != 0;
        if ((first & 0x70) != 0) throw new WebSocketProtocolException("WebSocket extensions were not negotiated");
        var opcode = first & 0x0f;
        var masked = (second & 0x80) != 0;
        var lengthMarker = second & 0x7f;
        long length;
        if (lengthMarker == 126) {
            length = readUnsigned(input, 2);
        } else if (lengthMarker == 127) {
            length = readUnsigned(input, 8);
            if (length < 0) throw new WebSocketProtocolException("Invalid 64-bit WebSocket payload length");
        } else {
            length = lengthMarker;
        }
        if (!masked) throw new WebSocketProtocolException("Client WebSocket frames must be masked");
        var controlFrame = opcode >= 8;
        if (controlFrame && (!fin || length > 125)) throw new WebSocketProtocolException("Invalid WebSocket control frame");
        if (length > MAX_FRAME) {
            throw new WebSocketProtocolException(CLOSE_MESSAGE_TOO_BIG, "WebSocket frame is too large");
        }
        var mask = input.readNBytes(4);
        var payload = input.readNBytes((int) length);
        if (mask.length != 4 || payload.length != length) throw new EOFException();
        for (var index = 0; index < payload.length; index++) payload[index] ^= mask[index & 3];
        return new WebSocketFrame(fin, opcode, payload);
    }

    private static long readUnsigned(InputStream input, int bytes) throws IOException {
        long result = 0;
        for (var index = 0; index < bytes; index++) {
            var next = input.read();
            if (next < 0) throw new EOFException();
            result = (result << 8) | next;
        }
        return result;
    }

    private static void writeHttp(BufferedOutputStream output, int status, String type, byte[] body) throws IOException {
        var message = status == 200 ? "OK" : status == 400 ? "Bad Request" : "Not Found";
        output.write(("HTTP/1.1 " + status + " " + message + "\r\n"
            + "Content-Type: " + type + "\r\n"
            + "Content-Length: " + body.length + "\r\n"
            + "Cache-Control: no-cache\r\n"
            + "X-Content-Type-Options: nosniff\r\n"
            + "Connection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        output.write(body);
        output.flush();
    }

    private static String contentType(String path) {
        if (path.endsWith(".html")) return "text/html; charset=utf-8";
        if (path.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (path.endsWith(".css")) return "text/css; charset=utf-8";
        if (path.endsWith(".json")) return "application/json; charset=utf-8";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".gz")) return "application/gzip";
        return "application/octet-stream";
    }

    @FunctionalInterface
    public interface RequestHandler {
        void handle(WebSocketConnection connection, String requestId, String method, String params);
    }

    public interface ConnectionListener {
        void opened(WebSocketConnection connection);

        void closed(WebSocketConnection connection);
    }

    public static final class WebSocketConnection {
        private final Socket socket;
        private final BufferedOutputStream output;

        private WebSocketConnection(Socket socket, BufferedOutputStream output) {
            this.socket = socket;
            this.output = output;
        }

        public void respond(String id, boolean ok, String payload) {
            var response = new HashMap<String, Object>();
            response.put("id", id);
            response.put("ok", ok);
            if (ok) response.put("result", JsonParser.parseString(payload));
            else response.put("error", payload);
            sendFrame(1, GSON.toJson(response).getBytes(StandardCharsets.UTF_8));
        }

        public void sendEvent(String event, JsonElement data) {
            var message = new HashMap<String, Object>();
            message.put("type", "event");
            message.put("event", event);
            message.put("data", data);
            sendFrame(1, GSON.toJson(message).getBytes(StandardCharsets.UTF_8));
        }

        private synchronized void sendFrame(int opcode, byte[] payload) {
            if (socket.isClosed()) return;
            try {
                output.write(0x80 | opcode);
                if (payload.length < 126) {
                    output.write(payload.length);
                } else if (payload.length <= 0xffff) {
                    output.write(126);
                    output.write(payload.length >>> 8);
                    output.write(payload.length);
                } else {
                    output.write(127);
                    var length = (long) payload.length;
                    for (var shift = 56; shift >= 0; shift -= 8) output.write((int) (length >>> shift));
                }
                output.write(payload);
                output.flush();
            } catch (IOException error) {
                try {
                    socket.close();
                } catch (IOException ignored) {
                }
            }
        }

        private void sendClose(int code, String reason) {
            var reasonBytes = reason.getBytes(StandardCharsets.UTF_8);
            var reasonLength = Math.min(reasonBytes.length, 123);
            var payload = new byte[reasonLength + 2];
            payload[0] = (byte) (code >>> 8);
            payload[1] = (byte) code;
            System.arraycopy(reasonBytes, 0, payload, 2, reasonLength);
            sendFrame(8, payload);
        }
    }

    private record HttpRequest(String path, Map<String, String> headers) {
    }

    record WebSocketFrame(boolean fin, int opcode, byte[] payload) {
    }

    private static final class WebSocketProtocolException extends IOException {
        private final int closeCode;

        private WebSocketProtocolException(String message) {
            this(CLOSE_PROTOCOL_ERROR, message);
        }

        private WebSocketProtocolException(int closeCode, String message) {
            super(message);
            this.closeCode = closeCode;
        }

        private int closeCode() {
            return closeCode;
        }
    }
}
