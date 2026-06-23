import clsx from "clsx";
import type { Computer } from "../types";

type ComputerListProps = {
  computers: Computer[];
  selectedId: string | null;
  onSelect: (computerId: string) => void;
};

export function ComputerList({ computers, selectedId, onSelect }: ComputerListProps) {
  return (
    <section className="card panel">
      <h2>Connected Computers</h2>
      <ul className="computer-list">
        {computers.map((computer) => (
          <li key={computer.id}>
            <button
              className={clsx("computer-item", selectedId === computer.id && "active")}
              onClick={() => onSelect(computer.id)}
              type="button"
            >
              <span>{computer.label}</span>
              <span className={clsx("status", computer.online ? "online" : "offline")}>
                {computer.online ? "online" : "offline"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
