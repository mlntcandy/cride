import {
  ArchiveIcon,
  ComponentInstanceIcon,
  DesktopIcon,
  FaceIcon,
  GlobeIcon,
  ImageIcon,
  LightningBoltIcon,
  MagicWandIcon,
  PaddingIcon,
  ReaderIcon,
  ReloadIcon,
  SliderIcon,
  SpeakerLoudIcon,
} from "@radix-ui/react-icons";
import { useEffect, useState } from "react";
import { loadPeripherals, type PeripheralInfo } from "../services/workspaceClient";
import { SaveIcon } from "./WorkspaceIcons";

export function PeripheralPane({
  computerId,
  onInsert,
  refreshToken,
}: {
  computerId: string;
  onInsert: (name: string) => void;
  refreshToken: number;
}) {
  const [peripherals, setPeripherals] = useState<PeripheralInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void loadPeripherals(computerId).then((result) => {
      if (active) setPeripherals(result);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load peripherals.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [computerId, refreshToken]);

  if (loading) {
    return <div className="peripheral-state" role="status"><ReloadIcon /> Loading peripherals…</div>;
  }
  if (error) {
    return <div className="peripheral-state peripheral-error" role="alert">{error}</div>;
  }
  if (peripherals.length === 0) {
    return <div className="peripheral-state" role="status">No peripherals attached</div>;
  }

  return (
    <div className="peripheral-list" aria-label="Attached peripherals">
      {peripherals.map((entry) => (
        <button
          className="peripheral-item"
          key={entry.name}
          onClick={() => onInsert(entry.name)}
          title={`Insert peripheral.wrap(${JSON.stringify(entry.name)})`}
          type="button"
        >
          <PeripheralIcon types={entry.types} />
          <span className="peripheral-name">{entry.name}</span>
          <span className="peripheral-type">{entry.types.join(", ") || "unknown"}</span>
        </button>
      ))}
    </div>
  );
}

type RecognizedPeripheralType =
  | "modem"
  | "redstone_relay"
  | "energy_storage"
  | "fluid_storage"
  | "inventory"
  | "command"
  | "printer"
  | "speaker"
  | "computer"
  | "turtle"
  | "monitor"
  | "drive";

const recognizedPeripheralTypes = new Set<string>([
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
]);

function PeripheralIcon({ types }: { types: string[] }) {
  const type = types.find((value) => recognizedPeripheralTypes.has(value)) as RecognizedPeripheralType | undefined;
  const iconProps = { "aria-hidden": true, "data-peripheral-icon": type ?? "unknown" };

  switch (type) {
    case "modem": return <GlobeIcon {...iconProps} />;
    case "redstone_relay": return <SliderIcon {...iconProps} />;
    case "energy_storage": return <LightningBoltIcon {...iconProps} />;
    case "fluid_storage": return <PaddingIcon {...iconProps} />;
    case "inventory": return <ArchiveIcon {...iconProps} />;
    case "command": return <MagicWandIcon {...iconProps} />;
    case "printer": return <ReaderIcon {...iconProps} />;
    case "speaker": return <SpeakerLoudIcon {...iconProps} />;
    case "computer": return <DesktopIcon {...iconProps} />;
    case "turtle": return <FaceIcon {...iconProps} />;
    case "monitor": return <ImageIcon {...iconProps} />;
    case "drive": return <SaveIcon {...iconProps} />;
    default: return <ComponentInstanceIcon {...iconProps} />;
  }
}
