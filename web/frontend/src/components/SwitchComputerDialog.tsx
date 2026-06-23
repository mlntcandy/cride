import * as Dialog from "@radix-ui/react-dialog";

export function SwitchComputerDialog({
  onSaveAndSwitch,
  onDiscardAndSwitch,
  onCancel,
}: {
  onSaveAndSwitch: () => Promise<void>;
  onDiscardAndSwitch: () => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content className="dialog" aria-describedby="switch-computer-description">
          <Dialog.Title className="dialog-title">Unsaved files</Dialog.Title>
          <Dialog.Description asChild>
            <p id="switch-computer-description">
              Save your changes before switching computers?
            </p>
          </Dialog.Description>
          <div className="dialog-actions">
            <button type="button" onClick={() => void onSaveAndSwitch()}>Save all</button>
            <button type="button" onClick={() => void onDiscardAndSwitch()}>Discard</button>
            <button type="button" onClick={onCancel}>Cancel</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
