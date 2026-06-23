import * as Dialog from "@radix-ui/react-dialog";
import { Cross2Icon } from "@radix-ui/react-icons";
import type { EditorSettings } from "../utils/editorSettings";

type SettingsDialogProps = {
  settings: EditorSettings;
  onChange: (settings: EditorSettings) => void;
  onClose: () => void;
};

export function SettingsDialog({
  settings,
  onChange,
  onClose,
}: SettingsDialogProps) {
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
          <div className="settings-content">
            <label className="setting-row">
              <span>
                <strong>Highlight unsupported ComputerCraft characters</strong>
                <small>
                  Mark characters the ComputerCraft terminal cannot enter or
                  display.
                </small>
              </span>
              <input
                checked={settings.highlightUnsupportedCharacters}
                onChange={(event) =>
                  onChange({
                    ...settings,
                    highlightUnsupportedCharacters: event.target.checked,
                  })
                }
                type="checkbox"
              />
            </label>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
