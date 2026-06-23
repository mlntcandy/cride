package com.mlntcandy.cride;

import java.util.UUID;

public sealed interface CrideLuaRequest permits CrideLuaRequest.Open, CrideLuaRequest.Execute, CrideLuaRequest.Close {
    record Open(UUID sessionId, String requestId) implements CrideLuaRequest {
    }

    record Execute(UUID sessionId, String requestId, String code) implements CrideLuaRequest {
    }

    record Close(UUID sessionId) implements CrideLuaRequest {
    }
}
