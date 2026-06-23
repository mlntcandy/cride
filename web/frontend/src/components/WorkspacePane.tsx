import { Component1Icon, FileIcon, FilePlusIcon, ReloadIcon } from "@radix-ui/react-icons";
import { useState, type ComponentProps } from "react";
import { FileExplorer } from "./FileExplorer";
import { PeripheralPane } from "./PeripheralPane";
import { FolderPlusIcon } from "./WorkspaceIcons";

type WorkspacePaneProps = ComponentProps<typeof FileExplorer> & {
  computerId: string | null;
  onInsertPeripheral: (name: string) => void;
  onNewFile: () => Promise<void>;
  onNewFolder: () => Promise<void>;
};

export function WorkspacePane({
  computerId,
  onInsertPeripheral,
  onNewFile,
  onNewFolder,
  ...explorerProps
}: WorkspacePaneProps) {
  const [tab, setTab] = useState<"files" | "peripherals">("files");
  const [peripheralRefresh, setPeripheralRefresh] = useState(0);

  return (
    <aside className="workspace-pane">
      <div className="workspace-tabs">
        <div className="workspace-tab-list" role="tablist" aria-label="Workspace browser">
          <button
            aria-label="Files"
            aria-selected={tab === "files"}
            className={tab === "files" ? "active" : ""}
            onClick={() => setTab("files")}
            role="tab"
            title="Files"
            type="button"
          >
            <FileIcon />
          </button>
          <button
            aria-label="Peripherals"
            aria-selected={tab === "peripherals"}
            className={tab === "peripherals" ? "active" : ""}
            onClick={() => setTab("peripherals")}
            role="tab"
            title="Peripherals"
            type="button"
          >
            <Component1Icon />
          </button>
        </div>
        <div className="workspace-actions">
          {tab === "files" ? (
            <>
              <button
                aria-label="New file"
                className="workspace-action"
                onClick={() => void onNewFile()}
                title="New file"
                type="button"
              >
                <FilePlusIcon />
              </button>
              <button
                aria-label="New folder"
                className="workspace-action"
                onClick={() => void onNewFolder()}
                title="New folder"
                type="button"
              >
                <FolderPlusIcon />
              </button>
            </>
          ) : (
            <button
              aria-label="Refresh peripherals"
              className="workspace-action"
              disabled={!computerId}
              onClick={() => setPeripheralRefresh((current) => current + 1)}
              title="Refresh peripherals"
              type="button"
            >
              <ReloadIcon />
            </button>
          )}
        </div>
      </div>
      <div className="workspace-tab-content">
        {tab === "files" ? <FileExplorer {...explorerProps} /> : computerId ? (
          <PeripheralPane
            computerId={computerId}
            onInsert={onInsertPeripheral}
            refreshToken={peripheralRefresh}
          />
        ) : (
          <div className="peripheral-state" role="status">Select a computer to view peripherals</div>
        )}
      </div>
    </aside>
  );
}
