import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Toolbar from "@radix-ui/react-toolbar";
import {
  CheckIcon,
  ChevronDownIcon,
  DesktopIcon,
  FaceIcon,
  GearIcon,
  MobileIcon,
} from "@radix-ui/react-icons";
import type { Computer, ComputerGroup } from "../types";
import { SaveIcon } from "./WorkspaceIcons";

type TopBarProps = {
  computerGroups: ComputerGroup[];
  selectedComputer: Computer | null;
  selectedComputerId: string | null;
  saving: boolean;
  canSave: boolean;
  onComputerSelect: (computerId: string) => Promise<void>;
  onSave: () => Promise<void>;
  onOpenRepl: () => void;
  onOpenSettings: () => void;
};

export function TopBar({
  computerGroups,
  selectedComputer,
  selectedComputerId,
  saving,
  canSave,
  onComputerSelect,
  onSave,
  onOpenRepl,
  onOpenSettings,
}: TopBarProps) {
  return (
    <Toolbar.Root className="topbar">
      <button
        aria-label={saving ? "Saving file" : "Save file"}
        className="icon-button"
        disabled={!canSave || saving}
        onClick={() => void onSave()}
        title={saving ? "Saving…" : "Save (Ctrl+S)"}
        type="button"
      >
        <SaveIcon />
      </button>
      <div className="topbar-spacer" />
      <Toolbar.ToggleGroup type="single" className="topbar-group">
        <Dropdown label="Computer" value={selectedComputer?.label ?? "None"}>
          {computerGroups.map((group) => (
            <ComputerGroupItems
              group={group}
              key={group.id}
              onComputerSelect={onComputerSelect}
              selectedComputerId={selectedComputerId}
            />
          ))}
        </Dropdown>
      </Toolbar.ToggleGroup>
      <button aria-label="Open Lua session" className="icon-button settings-button" onClick={onOpenRepl} title="Lua REPL" type="button">
        <TerminalIcon />
      </button>
      <button
        aria-label="Open settings"
        className="icon-button settings-button"
        onClick={onOpenSettings}
        title="Settings"
        type="button"
      >
        <GearIcon />
      </button>
    </Toolbar.Root>
  );
}

function TerminalIcon() {
  return <svg aria-hidden="true" fill="none" viewBox="0 0 15 15"><rect height="11" rx="1" stroke="currentColor" width="13" x="1" y="2" /><path d="m3.5 5 2 2-2 2M7.5 10h3" stroke="currentColor" /></svg>;
}

function ComputerGroupItems({
  group,
  selectedComputerId,
  onComputerSelect,
  depth = 0,
}: {
  group: ComputerGroup;
  selectedComputerId: string | null;
  onComputerSelect: (computerId: string) => Promise<void>;
  depth?: number;
}) {
  const empty = !(group.computers?.length || group.groups?.length);
  return (
    <DropdownMenu.Group className="computer-menu-group">
      <DropdownMenu.Label className={`computer-menu-label depth-${depth}`}>
        {group.label}
      </DropdownMenu.Label>
      {(group.computers ?? []).map((computer) => (
        <DropdownMenu.Item
          key={`${group.id}:${computer.id}`}
          className={`menu-item computer-menu-item depth-${depth}${computer.online ? "" : " offline"}`}
          disabled={!computer.online}
          onSelect={() => void onComputerSelect(computer.id)}
        >
          <span className={`menu-computer${computer.advanced ? " advanced" : ""}`}>
            <ComputerIcon kind={computer.kind} />
            {computer.label}
          </span>
          {selectedComputerId === computer.id ? <CheckIcon /> : null}
        </DropdownMenu.Item>
      ))}
      {(group.groups ?? []).map((child) => (
        <ComputerGroupItems
          depth={depth + 1}
          group={child}
          key={child.id}
          onComputerSelect={onComputerSelect}
          selectedComputerId={selectedComputerId}
        />
      ))}
      {empty && group.emptyMessage ? (
        <div className={`computer-menu-empty depth-${depth}`}>{group.emptyMessage}</div>
      ) : null}
    </DropdownMenu.Group>
  );
}

function ComputerIcon({ kind }: { kind: Computer["kind"] }) {
  if (kind === "pocket") return <MobileIcon />;
  if (kind === "turtle") return <FaceIcon />;
  return <DesktopIcon />;
}

function Dropdown({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button className="topbar-trigger" type="button">
          <span>{label}</span>
          <strong>{value}</strong>
          <ChevronDownIcon />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" sideOffset={6} align="start">
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
