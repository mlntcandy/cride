package com.mlntcandy.cride.mixin;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mlntcandy.cride.CrideLuaMachineBridge;
import com.mlntcandy.cride.CrideLuaMachines;
import com.mlntcandy.cride.CrideLuaRequest;
import com.mlntcandy.cride.CrideLuaSession;
import com.mlntcandy.cride.CrideRepl;
import com.mlntcandy.cride.CrideCobaltThreads;
import dan200.computercraft.core.lua.CobaltLuaMachine;
import dan200.computercraft.core.lua.MachineResult;
import org.squiddev.cobalt.Constants;
import org.squiddev.cobalt.LuaError;
import org.squiddev.cobalt.LuaState;
import org.squiddev.cobalt.LuaTable;
import org.squiddev.cobalt.LuaThread;
import org.squiddev.cobalt.LuaValue;
import org.squiddev.cobalt.ValueFactory;
import org.squiddev.cobalt.Varargs;
import org.squiddev.cobalt.compiler.CompileException;
import org.squiddev.cobalt.compiler.LoadState;
import org.squiddev.cobalt.function.VarArgFunction;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import org.spongepowered.asm.mixin.gen.Invoker;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.Queue;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;

@Mixin(value = CobaltLuaMachine.class, remap = false)
public abstract class CobaltLuaMachineMixin implements CrideLuaMachineBridge {
    @Shadow @Final private LuaState state;

    private final Queue<CrideLuaRequest> cride$requests = new ConcurrentLinkedQueue<>();
    private final Map<UUID, CrideLuaSession> cride$sessions = new HashMap<>();

    @Override
    public void cride$open(UUID sessionId, String requestId) {
        cride$requests.add(new CrideLuaRequest.Open(sessionId, requestId));
    }

    @Override
    public void cride$execute(UUID sessionId, String requestId, String code) {
        cride$requests.add(new CrideLuaRequest.Execute(sessionId, requestId, code));
    }

    @Override
    public void cride$close(UUID sessionId) {
        cride$requests.add(new CrideLuaRequest.Close(sessionId));
    }

    @Invoker("toValues")
    protected abstract Varargs cride$convertValues(Object[] arguments) throws LuaError;

    @Inject(method = "handleEvent", at = @At("HEAD"), cancellable = true)
    private void cride$handleSessions(
        String eventName,
        Object[] arguments,
        CallbackInfoReturnable<MachineResult> callback
    ) {
        var hadPausedSession = cride$sessions.values().stream().anyMatch(session -> session.paused);
        CrideLuaRequest request;
        while ((request = cride$requests.poll()) != null) cride$apply(request);

        if (eventName == null) {
            if (!hadPausedSession) return;
            for (var session : new ArrayList<>(cride$sessions.values())) {
                if (session.paused) cride$resume(session, Constants.NONE);
            }
            callback.setReturnValue(cride$sessions.values().stream().anyMatch(session -> session.paused)
                ? MachineResult.PAUSE : MachineResult.OK);
            return;
        }
        if (cride$sessions.values().stream().anyMatch(session -> session.paused)) {
            callback.setReturnValue(MachineResult.PAUSE);
            return;
        }
        if (eventName.equals("cride_session_tick")) return;
        final Varargs resume;
        try {
            resume = ValueFactory.varargsOf(ValueFactory.valueOf(eventName), cride$convertValues(arguments));
        } catch (LuaError error) {
            return;
        }
        for (var session : new ArrayList<>(cride$sessions.values())) {
            if (session.thread == null || (session.filter != null && !session.filter.equals(eventName) && !eventName.equals("terminate"))) {
                continue;
            }
            cride$resume(session, resume);
        }
        if (cride$sessions.values().stream().anyMatch(session -> session.paused)) {
            callback.setReturnValue(MachineResult.PAUSE);
        }
    }

    @Inject(method = "close", at = @At("HEAD"))
    private void cride$closeSessions(CallbackInfo callback) {
        for (var session : cride$sessions.values()) {
            if (session.requestId != null) CrideRepl.completeDirect(session.requestId, false, cride$error("Computer stopped.", session));
        }
        cride$sessions.clear();
        cride$requests.clear();
        CrideLuaMachines.unbind((CrideLuaMachineBridge) this);
    }

    private void cride$apply(CrideLuaRequest request) {
        if (request instanceof CrideLuaRequest.Open open) {
            var environment = new LuaTable();
            environment.rawset("_G", environment);
            var metatable = new LuaTable();
            metatable.rawset("__index", new VarArgFunction() {
                @Override
                protected Varargs invoke(LuaState ignored, Varargs args) {
                    var key = args.arg(2);
                    return key.isString() && key.toString().equals("shell") ? Constants.NIL : state.globals().rawget(key);
                }
            });
            environment.setMetatable(state, metatable);
            cride$sessions.put(open.sessionId(), new CrideLuaSession(environment));

            var result = new JsonObject();
            result.addProperty("sessionId", open.sessionId().toString());
            CrideRepl.completeDirect(open.requestId(), true, result.toString());
        } else if (request instanceof CrideLuaRequest.Execute execute) {
            var session = cride$sessions.get(execute.sessionId());
            if (session == null) {
                CrideRepl.completeDirect(execute.requestId(), false, cride$error("Lua session is no longer available.", null));
            } else if (session.thread != null) {
                CrideRepl.completeDirect(execute.requestId(), false, cride$error("The previous snippet is still waiting for an event.", session));
            } else {
                session.output.clear();
                session.requestId = execute.requestId();
                session.environment.rawset("print", new VarArgFunction() {
                    @Override
                    protected Varargs invoke(LuaState ignored, Varargs args) {
                        var line = new StringBuilder();
                        for (var i = 1; i <= args.count(); i++) {
                            if (i > 1) line.append('\t');
                            line.append(cride$render(args.arg(i)));
                        }
                        session.output.add(line.toString());
                        return Constants.NONE;
                    }
                });
                try {
                    var function = cride$compile(execute.code(), session.environment);
                    session.thread = new LuaThread(state, function);
                    cride$resume(session, Constants.NONE);
                } catch (CompileException | LuaError error) {
                    session.requestId = null;
                    CrideRepl.completeDirect(execute.requestId(), false, cride$error(error.getMessage(), session));
                }
            }
        } else if (request instanceof CrideLuaRequest.Close close) {
            var session = cride$sessions.remove(close.sessionId());
            if (session != null && session.requestId != null) {
                CrideRepl.completeDirect(session.requestId, false, cride$error("Lua session closed.", session));
            }
        }
    }

    private org.squiddev.cobalt.function.LuaClosure cride$compile(String code, LuaTable environment) throws CompileException, LuaError {
        try {
            return LoadState.load(state, cride$input("return " + code), "=cride", environment);
        } catch (CompileException ignored) {
            return LoadState.load(state, cride$input(code), "=cride", environment);
        }
    }

    private void cride$resume(CrideLuaSession session, Varargs arguments) {
        var requestId = session.requestId;
        if (requestId == null || session.thread == null) return;
        try {
            var previousThread = state.getCurrentThread();
            final Varargs results;
            try {
                results = LuaThread.run(session.thread, arguments);
            } finally {
                CrideCobaltThreads.restore(state, previousThread);
            }
            if (results == null) {
                session.paused = true;
                return;
            }
            session.paused = false;
            if (session.thread.isAlive()) {
                var filter = results.first();
                session.filter = filter.isString() ? filter.toString() : null;
                return;
            }

            var payload = new JsonObject();
            var output = new JsonArray();
            for (var line : session.output) output.add(line);
            payload.add("output", output);
            var values = new JsonArray();
            for (var i = 1; i <= results.count(); i++) values.add(cride$render(results.arg(i)));
            payload.add("values", values);
            session.thread = null;
            session.filter = null;
            session.requestId = null;
            CrideRepl.completeDirect(requestId, true, payload.toString());
        } catch (LuaError error) {
            session.thread = null;
            session.filter = null;
            session.requestId = null;
            session.paused = false;
            CrideRepl.completeDirect(requestId, false, cride$error(error.getMessage(), session));
        }
    }

    private static ByteArrayInputStream cride$input(String value) {
        return new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8));
    }

    private static String cride$render(LuaValue value) {
        if (value.isNil()) return "nil";
        if (value.isString()) return value.toString();
        return value.toString();
    }

    private static String cride$error(String message, CrideLuaSession session) {
        var payload = new JsonObject();
        payload.addProperty("error", message == null ? "Lua execution failed." : message);
        var output = new JsonArray();
        if (session != null) for (var line : session.output) output.add(line);
        payload.add("output", output);
        return payload.toString();
    }

}
