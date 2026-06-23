package com.mlntcandy.cride;

import java.util.UUID;

public interface CrideLuaMachineBridge {
    void cride$open(UUID sessionId, String requestId);

    void cride$execute(UUID sessionId, String requestId, String code);

    void cride$close(UUID sessionId);
}
