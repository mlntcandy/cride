type ConnectPanelProps = {
  onConnect: () => Promise<void>;
  busy: boolean;
  error?: string;
};

export function ConnectPanel({ onConnect, busy, error }: ConnectPanelProps) {
  return (
    <section className="connect-panel card">
      <div className="title-row">
        <h1>CRIDE</h1>
        <span className="badge">Minecraft</span>
      </div>
      <p className="muted">
        Join a world with an open computer, a powered pocket computer, or a registered development modem.
      </p>
      <button
        className="regenerate-id"
        disabled={busy}
        onClick={() => void onConnect()}
        type="button"
      >
        {busy ? "Connecting…" : "Connect to Minecraft"}
      </button>
      {error ? <p className="connect-error" role="alert">{error}</p> : null}
      <p className="connection-status" aria-live="polite">
        {busy ? "Waiting for Minecraft…" : "Make a computer available, then reconnect."}
      </p>
    </section>
  );
}
