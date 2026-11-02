/** Local line icons share one weight and remain available without a network. */
const PATHS = {
  palette: "M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h5a3 3 0 0 0 3-3c0-4-4-7-9-7 M7 8h.01 M12 6h.01 M17 8h.01 M6 13h.01",
  typography: "M3 5h14 M10 5v15 M6 20h8 M16 14h6 M19 11v9",
  document: "M14 3H5v18h14V8z M14 3v5h5 M8 12h8 M8 16h6",
  "document-plus": "M14 3H5v18h14V8z M14 3v5h5 M8 12h4 M8 16h4 M18 12v6 M15 15h6",
  book: "M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1z M12 5v15 M5 8h4 M15 8h4 M5 12h4 M15 12h4",
  folder: "M3 6h6l2 2h10v12H3z",
  "folder-open": "M3 17V6h6l2 2h10v3 M3 20h16l3-9H6z",
  "new-folder": "M3 6h6l2 2h10v12H3z M12 11v6 M9 14h6",
  plus: "M12 5v14 M5 12h14",
  close: "M6 6l12 12 M18 6 6 18",
  remove: "M5 12h14",
  search: "M16.5 16.5 21 21 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  "text-search": "M3 4h15 M3 9h9 M3 14h5 M17 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M20 20l2 2",
  settings: "M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0",
  sidebar: "M4 4h16v16H4z M9 4v16",
  panels: "M3 4h18v16H3z M9 4v16 M3 9h6",
  code: "M8 7 3 12l5 5 M16 7l5 5-5 5 M14 4l-4 16",
  preview: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  split: "M3 4h18v16H3z M12 4v16",
  "split-vertical": "M3 4h18v16H3z M3 12h18",
  bold: "M6 4h7a4 4 0 0 1 0 8H6z M6 12h8a4 4 0 0 1 0 8H6z",
  italic: "M19 4h-9 M14 20H5 M15 4 9 20",
  underline: "M6 4v7a6 6 0 0 0 12 0V4 M4 21h16",
  strikethrough: "M4 12h16 M7 5.5c1.1-1.1 2.8-1.7 5-1.7 3.3 0 5.3 1.5 5.3 4 0 .9-.3 1.6-.8 2.2 M7.4 14.4c-.6.6-.9 1.4-.9 2.3 0 2.5 2 4 5.5 4 2 0 3.7-.6 4.8-1.6",
  image: "M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M15.5 8.5h.01",
  math: "M4 17 9 7l5 10 M6.5 12h5 M16 7h4l-4 10h4",
  "format-clear": "m4 7 5-3h11 M7 7l8 13 M4 20h9 M17 4l-7 16",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  save: "M4 3h13l4 4v14H3V3z M7 3v6h9V3 M7 21v-8h10v8",
  outline: "M8 5h13 M8 12h10 M8 19h13 M3 5h1 M3 12h1 M3 19h1",
  chevron: "M9 5l7 7-7 7",
  edit: "M15 4l5 5 M3 21l5-1L21 7l-5-5L3 15z",
  trash: "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
  check: "M4 12l5 5L20 6",
  copy: "M9 9h12v12H9z M15 9V3H3v12h6",
  alert: "M12 8v5 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  focus: "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6",
  enter: "M19 5v9H5 M10 9l-5 5 5 5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, className = "" }: { name: IconName; size?: number; className?: string }) {
  return <svg className={`ui-icon ${className}`} width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false" data-icon={name}><path d={PATHS[name]} /></svg>;
}
