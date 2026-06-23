import type { SVGProps } from "react";

export function SaveIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 15 15" {...props}>
      <path d="M2.5 1.5h8l2 2v10h-10v-12Z" stroke="currentColor" />
      <path d="M4.5 1.5v4h5v-4M4.5 13.5v-5h6v5" stroke="currentColor" />
    </svg>
  );
}

export function FolderIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 15 15" {...props}>
      <path d="M1.5 3.5h4l1 1h7v8h-12v-9Z" stroke="currentColor" />
    </svg>
  );
}

export function FolderPlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 15 15" {...props}>
      <path d="M1.5 3.5h4l1 1h7v8h-12v-9Z" stroke="currentColor" />
      <path d="M7.5 6.5v4M5.5 8.5h4" stroke="currentColor" />
    </svg>
  );
}

export function ChipIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 15 15" {...props}>
      <rect height="8" rx="1" stroke="currentColor" width="8" x="3.5" y="3.5" />
      <path d="M5.5 1.5v2M7.5 1.5v2M9.5 1.5v2M5.5 11.5v2M7.5 11.5v2M9.5 11.5v2M1.5 5.5h2M1.5 7.5h2M1.5 9.5h2M11.5 5.5h2M11.5 7.5h2M11.5 9.5h2" stroke="currentColor" />
      <rect height="3" stroke="currentColor" width="3" x="6" y="6" />
    </svg>
  );
}
