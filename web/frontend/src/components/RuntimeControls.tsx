type RuntimeControlsProps = {
  selectedFile: string | null;
  onRun: () => Promise<void>;
  onStop: () => Promise<void>;
  onReboot: () => Promise<void>;
};

export function RuntimeControls({
  selectedFile,
  onRun,
  onStop,
  onReboot
}: RuntimeControlsProps) {
  return (
    <div className="runtime-controls card">
      <h2>Runtime</h2>
      <div className="controls-row">
        <button type="button" disabled={!selectedFile} onClick={() => onRun()}>
          Run Selected
        </button>
        <button type="button" onClick={() => onStop()}>
          Stop
        </button>
        <button type="button" onClick={() => onReboot()}>
          Reboot
        </button>
      </div>
    </div>
  );
}
