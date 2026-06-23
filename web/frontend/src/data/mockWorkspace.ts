import type { WorkspaceFile, Computer, TerminalEntry } from "../types";

export const mockComputers: Computer[] = [
  { id: "alpha-1", label: "Miner Control", kind: "computer", advanced: false, online: true, revision: 0 },
  { id: "beta-2", label: "Factory Brain", kind: "turtle", advanced: true, online: true, revision: 0 },
  { id: "gamma-3", label: "Rail Dispatcher", kind: "pocket", advanced: false, online: false, revision: 0 }
];

export const mockFiles: WorkspaceFile[] = [
  { kind: "dir", path: "/" , content: "" },
  { kind: "dir", path: "/lib", content: "" },
  { kind: "dir", path: "/programs", content: "" },
  {
    kind: "file",
    path: "/startup.lua",
    content: [
      "local ui = require('lib.ui')",
      "local run = require('programs.dispatch')",
      "",
      "ui.banner('CRIDE bootstrap')",
      "run()"
    ].join("\n")
  },
  {
    kind: "file",
    path: "/lib/ui.lua",
    content: [
      "local M = {}",
      "",
      "function M.banner(text)",
      "  term.setTextColor(colors.cyan)",
      "  print('=== ' .. text .. ' ===')",
      "  term.setTextColor(colors.white)",
      "end",
      "",
      "return M"
    ].join("\n")
  },
  {
    kind: "file",
    path: "/programs/dispatch.lua",
    content: [
      "return function()",
      "  print('Dispatch online.')",
      "end"
    ].join("\n")
  }
];

export const mockTerminal: TerminalEntry[] = [
  { ts: Date.now() - 5500, text: "[agent] connected: alpha-1" },
  { ts: Date.now() - 3000, text: "[runtime] loaded /startup.lua" },
  { ts: Date.now() - 1000, text: "[program] Dispatch online." }
];
