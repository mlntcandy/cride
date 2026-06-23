import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloseFileDialog } from "./CloseFileDialog";

describe("CloseFileDialog", () => {
  it("has an accessible name and closes with Escape", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <CloseFileDialog
        path="/startup.lua"
        onSave={vi.fn(async () => undefined)}
        onDiscard={vi.fn(async () => undefined)}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Save changes?" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
