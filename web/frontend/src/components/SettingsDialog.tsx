import * as Dialog from "@radix-ui/react-dialog";
import { Cross2Icon } from "@radix-ui/react-icons";

type SettingsDialogProps = { onClose: () => void };

export function SettingsDialog({ onClose }: SettingsDialogProps) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content className="dialog settings-dialog" aria-describedby={undefined}>
          <header className="dialog-header">
            <Dialog.Title>Settings</Dialog.Title>
            <Dialog.Close asChild>
              <button aria-label="Close settings" className="icon-button" type="button"><Cross2Icon /></button>
            </Dialog.Close>
          </header>
          <div className="settings-content" />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
