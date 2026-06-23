import * as Dialog from "@radix-ui/react-dialog";
import { Cross2Icon } from "@radix-ui/react-icons";
import { useEffect, useRef, useState } from "react";
import { closeRepl, executeRepl, openRepl } from "../services/workspaceClient";

export function ReplPane({ computerId, label, onClose }: {
  computerId: string;
  label: string;
  onClose: () => void;
}) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    void openRepl(computerId).then(({ sessionId: id }) => {
      if (!active) {
        void closeRepl(computerId, id);
        return;
      }
      sessionRef.current = id;
      setSessionId(id);
      setLines([`Lua session opened on ${label}`]);
    }).catch((error: unknown) => {
      if (active) setLines([error instanceof Error ? error.message : "Could not open Lua session."]);
    });
    return () => {
      active = false;
      const id = sessionRef.current;
      sessionRef.current = null;
      if (id) void closeRepl(computerId, id);
    };
  }, [computerId, label]);

  async function execute() {
    if (!sessionId || !code.trim() || busy) return;
    const source = code;
    setCode("");
    setBusy(true);
    setLines((current) => [...current, `> ${source}`]);
    try {
      const result = await executeRepl(computerId, sessionId, source);
      setLines((current) => [...current, ...result.output, ...result.values.map((value) => `= ${value}`)]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Execution failed.";
      try {
        const parsed = JSON.parse(message) as { error?: string; output?: string[] };
        setLines((current) => [...current, ...(parsed.output ?? []), `! ${parsed.error ?? message}`]);
      } catch {
        setLines((current) => [...current, `! ${message}`]);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content className="dialog repl-dialog" aria-describedby={undefined}>
          <header className="dialog-header">
            <Dialog.Title>Lua · {label}</Dialog.Title>
            <Dialog.Close asChild>
              <button className="icon-button" aria-label="Close Lua session" type="button"><Cross2Icon /></button>
            </Dialog.Close>
          </header>
          <pre className="repl-output" aria-live="polite">{lines.join("\n")}</pre>
          <textarea
            autoFocus
            aria-label="Lua code"
            className="repl-input"
            disabled={!sessionId || busy}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void execute();
              }
            }}
            placeholder={sessionId ? "Lua expression or chunk…" : "Opening session…"}
            value={code}
          />
          <button className="repl-run" disabled={!sessionId || busy || !code.trim()} onClick={() => void execute()} type="button">
            {busy ? "Running…" : "Run · Ctrl+Enter"}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
