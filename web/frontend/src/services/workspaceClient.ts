import type { ComputerCatalog, WorkspaceFile } from "../types";
import { CrideClient, type CrideConnectionState, type CrideServerEvent } from "./crideClient";
import { mapWithConcurrency } from "../utils/async";

const client = new CrideClient();

export async function connectRemote(): Promise<void> {
  await client.connect();
}

export async function reconnectRemote(): Promise<void> {
  await client.connect();
}

export function subscribeConnectionState(
  listener: (state: CrideConnectionState) => void,
): () => void {
  return client.subscribeConnectionState(listener);
}

export function subscribeServerEvents(
  listener: (event: CrideServerEvent) => void,
): () => void {
  return client.subscribeEvents(listener);
}

export function disconnectRemote(): void {
  client.close();
}

export async function loadComputers(): Promise<ComputerCatalog> {
  return client.request<ComputerCatalog>("computers");
}

export async function loadWorkspace(computerId: string): Promise<WorkspaceFile[]> {
  return [{ kind: "dir", path: "/", content: "", readOnly: false, mountRoot: true }, ...await loadDirectory(computerId, "/")];
}

export async function loadDirectory(
  _computerId: string,
  directory: string,
): Promise<WorkspaceFile[]> {
  const names = await client.request<string[]>("list", { computerId: _computerId, path: directory });
  const entries = await mapWithConcurrency([...new Set(names)], 12, async (name): Promise<WorkspaceFile | null> => {
    const path = directory === "/" ? `/${name}` : `${directory}/${name}`;
    const stat = await client.request<{ exists: boolean; directory?: boolean; writable?: boolean; mount?: boolean }>("stat", { computerId: _computerId, path });
    if (!stat.exists) return null;
    return {
      kind: stat.directory ? "dir" : "file",
      path,
      content: "",
      readOnly: stat.writable === false,
      mountRoot: stat.mount === true,
    } satisfies WorkspaceFile;
  });
  return entries.filter((entry): entry is WorkspaceFile => entry !== null);
}

export async function readFile(_computerId: string, path: string): Promise<string> {
  return client.request<string>("read", { computerId: _computerId, path });
}

export async function saveFile(_computerId: string, path: string, content: string): Promise<void> {
  await client.request("write", { computerId: _computerId, path, content });
}

export async function createFile(_computerId: string, path: string): Promise<void> {
  await client.request("write", { computerId: _computerId, path, content: "" });
}

export async function createDirectory(_computerId: string, path: string): Promise<void> {
  await client.request("mkdir", { computerId: _computerId, path });
}

export async function movePath(_computerId: string, source: string, destination: string): Promise<void> {
  await client.request("move", { computerId: _computerId, source, destination });
}

export async function deletePath(_computerId: string, path: string): Promise<void> {
  await client.request("delete", { computerId: _computerId, path });
}

export async function openRepl(computerId: string): Promise<{ sessionId: string }> {
  return client.request("repl.open", { computerId });
}

export async function executeRepl(
  computerId: string,
  sessionId: string,
  code: string,
): Promise<{ output: string[]; values: string[] }> {
  return client.request("repl.exec", { computerId, sessionId, code });
}

export async function closeRepl(computerId: string, sessionId: string): Promise<void> {
  await client.request("repl.close", { computerId, sessionId });
}

export type PeripheralInfo = {
  name: string;
  types: string[];
};

const PERIPHERAL_QUERY = `
local rows = {}
for _, name in ipairs(peripheral.getNames()) do
  local types = { peripheral.getType(name) }
  rows[#rows + 1] = name .. string.char(31) .. table.concat(types, string.char(29))
end
return table.concat(rows, string.char(30))
`;

export async function loadPeripherals(computerId: string): Promise<PeripheralInfo[]> {
  const { sessionId } = await openRepl(computerId);
  try {
    const result = await executeRepl(computerId, sessionId, PERIPHERAL_QUERY);
    const rows = result.values[0] ?? "";
    if (!rows) return [];
    return rows.split("\x1e").map((row) => {
      const [name, serializedTypes = ""] = row.split("\x1f", 2);
      return {
        name,
        types: serializedTypes ? serializedTypes.split("\x1d") : [],
      };
    });
  } finally {
    try {
      await closeRepl(computerId, sessionId);
    } catch {
      // The computer may have stopped after returning the discovery result.
    }
  }
}
