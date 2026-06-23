package com.mlntcandy.cride;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

final class IntegratedWebServerTest {
    @Test
    void readsA127BytePayloadEncodedWithThe16BitLengthForm() throws Exception {
        var payload = new byte[127];
        for (var index = 0; index < payload.length; index++) payload[index] = (byte) index;

        var frame = IntegratedWebServer.readFrame(new ByteArrayInputStream(maskedTextFrame(payload)));

        assertTrue(frame.fin());
        assertEquals(1, frame.opcode());
        assertArrayEquals(payload, frame.payload());
    }

    private static byte[] maskedTextFrame(byte[] payload) {
        var frame = new ByteArrayOutputStream();
        frame.write(0x81);
        frame.write(0x80 | 126);
        frame.write(payload.length >>> 8);
        frame.write(payload.length);
        var mask = new byte[] { 0x12, 0x34, 0x56, 0x78 };
        frame.writeBytes(mask);
        for (var index = 0; index < payload.length; index++) frame.write(payload[index] ^ mask[index & 3]);
        return frame.toByteArray();
    }
}
