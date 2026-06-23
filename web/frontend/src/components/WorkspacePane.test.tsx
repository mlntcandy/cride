import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { loadPeripherals } from "../services/workspaceClient";
import { WorkspacePane } from "./WorkspacePane";

vi.mock("../services/workspaceClient", () => ({
  loadPeripherals: vi.fn(),
}));

const explorerHandlers = {
  onOpen: vi.fn(async () => undefined),
  onToggleDir: vi.fn(async () => undefined),
  onMove: vi.fn(async () => undefined),
  onRename: vi.fn(async () => undefined),
  onDelete: vi.fn(async () => undefined),
  onDeleteImmediately: vi.fn(async () => undefined),
  onCreateFile: vi.fn(async () => undefined),
  onCreateDirectory: vi.fn(async () => undefined),
};

describe("WorkspacePane", () => {
  it("loads peripherals on demand and inserts the selected one", async () => {
    vi.mocked(loadPeripherals).mockResolvedValue([
      { name: "left", types: ["modem", "peripheral_hub"] },
      { name: "back", types: ["monitor"] },
    ]);
    const onInsertPeripheral = vi.fn();
    const user = userEvent.setup();

    render(
      <WorkspacePane
        computerId="computer-1"
        files={[]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        onInsertPeripheral={onInsertPeripheral}
        onNewFile={explorerHandlers.onOpen}
        onNewFolder={explorerHandlers.onToggleDir}
        {...explorerHandlers}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Peripherals" }));
    expect(await screen.findByText("peripheral_hub", { exact: false })).toBeInTheDocument();
    expect(loadPeripherals).toHaveBeenCalledWith("computer-1");

    await user.click(screen.getByRole("button", { name: "Refresh peripherals" }));
    expect(loadPeripherals).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: /left/i }));
    expect(onInsertPeripheral).toHaveBeenCalledWith("left");
  });

  it("uses type-specific peripheral icons and preserves the unknown fallback", async () => {
    vi.mocked(loadPeripherals).mockResolvedValue([
      { name: "modem", types: ["modem", "peripheral_hub"] },
      { name: "relay", types: ["redstone_relay"] },
      { name: "energy", types: ["energy_storage"] },
      { name: "tank", types: ["fluid_storage"] },
      { name: "inventory", types: ["inventory"] },
      { name: "command", types: ["command"] },
      { name: "printer", types: ["printer"] },
      { name: "speaker", types: ["speaker"] },
      { name: "computer", types: ["computer"] },
      { name: "turtle", types: ["turtle"] },
      { name: "monitor", types: ["monitor"] },
      { name: "drive", types: ["drive"] },
      { name: "unknown", types: ["custom_peripheral"] },
    ]);
    const user = userEvent.setup();
    const { container } = render(
      <WorkspacePane
        computerId="computer-1"
        files={[]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        onInsertPeripheral={vi.fn()}
        onNewFile={explorerHandlers.onOpen}
        onNewFolder={explorerHandlers.onToggleDir}
        {...explorerHandlers}
      />,
    );

    await user.click(within(container).getByRole("tab", { name: "Peripherals" }));
    await within(container).findByText("custom_peripheral");

    for (const type of [
      "modem",
      "redstone_relay",
      "energy_storage",
      "fluid_storage",
      "inventory",
      "command",
      "printer",
      "speaker",
      "computer",
      "turtle",
      "monitor",
      "drive",
      "unknown",
    ]) {
      expect(container.querySelector(`[data-peripheral-icon="${type}"]`)).toBeInTheDocument();
    }
  });
});
