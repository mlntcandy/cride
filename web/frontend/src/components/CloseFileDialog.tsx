import * as Dialog from "@radix-ui/react-dialog";

type CloseFileDialogProps = {
  path: string;
  onSave: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onCancel: () => void;
};

export function CloseFileDialog({ path, onSave, onDiscard, onCancel }: CloseFileDialogProps) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content className="dialog" aria-describedby="close-file-description">
          <Dialog.Title className="dialog-title">Save changes?</Dialog.Title>
          <Dialog.Description asChild>
            <p id="close-file-description">
              Save changes to <code>{path.split("/").at(-1)}</code> before closing?
            </p>
          </Dialog.Description>
          <div className="dialog-actions">
            <button type="button" onClick={() => void onSave()}>Save</button>
            <button type="button" onClick={() => void onDiscard()}>Discard</button>
            <button type="button" onClick={onCancel}>Cancel</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
