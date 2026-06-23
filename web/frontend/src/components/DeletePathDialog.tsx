import * as Dialog from "@radix-ui/react-dialog";
import type { WorkspaceFile } from "../types";
import { basename } from "../utils/path";

type DeletePathDialogProps = {
  path: string;
  kind: WorkspaceFile["kind"];
  onDelete: () => Promise<void>;
  onCancel: () => void;
};

export function DeletePathDialog({ path, kind, onDelete, onCancel }: DeletePathDialogProps) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content className="dialog" aria-describedby="delete-path-description">
          <div className="dialog-header">
            <Dialog.Title>Delete {kind === "dir" ? "folder" : "file"}?</Dialog.Title>
          </div>
          <Dialog.Description asChild>
            <p id="delete-path-description">
              Delete <code>{basename(path)}</code>
              {kind === "dir" ? " and all of its contents" : ""}? This cannot be undone.
            </p>
          </Dialog.Description>
          <div className="dialog-actions">
            <button className="danger-button" type="button" onClick={() => void onDelete()}>Delete</button>
            <button type="button" onClick={onCancel}>Cancel</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
