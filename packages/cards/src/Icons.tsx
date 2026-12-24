import type { ReactNode } from "react";
import type { ActionId } from "./types";

/**
 * Власні знаки: прямі зрізані штрихи, сітка 24. У піксельній шкірі ті самі шляхи
 * малюються без згладжування. Кожен знак стоїть поруч зі словом або має назву для читача екрана.
 */
const P: Record<ActionId | "back" | "swap" | "force" | "sound" | "mute", ReactNode> = {
  today: <path d="M3 14h18l-3 6H6ZM12 3v8M8 7.5l4 4 4-4" />,
  takeoff: <path d="M3 14h18l-3 6H6ZM12 11V3M8 6.5l4-4 4 4" />,
  done: <path d="M4 12.5 9.5 18 20 6" />,
  start: <path d="M7 4v16l12-8Z" />,
  stop: <path d="M7 5v14M17 5v14" />,
  guess: <path d="M12 3v11M8 14h8l-1.5 6h-5ZM5 3h14" />,
  cut: <path d="M5 4h14v16H5ZM13 1l-3 7 4 3-4 5 2 7" />,
  parts: <path d="M4 5h16v4H4ZM4 15h16v4H4ZM12 9v6" />,
  letgo: <path d="M12 3v9M8 8.5l4 4 4-4M3 17l4-2 5 2 5-2 4 2M3 21l4-2 5 2 5-2 4 2" />,
  open: <path d="M5 4h14v16H5ZM8.5 9h7M8.5 13h7" />,
  up: <path d="M12 20V5M6 11l6-6 6 6" />,
  down: <path d="M12 4v15M6 13l6 6 6-6" />,
  back: <path d="M20 18v-5H5M10 7l-6 6 6 5" />,
  swap: <path d="M3 8h15l-4-4M21 16H6l4 4" />,
  force: <path d="M3 16h18l-3 5H6ZM12 13V9M12 6V3" />,
  sound: <path d="M4 9v6h4l5 5V4L8 9ZM17 8l2 4-2 4" />,
  mute: <path d="M4 9v6h4l5 5V4L8 9ZM17 9l4 6M21 9l-4 6" />,
};

export function Icon({ name }: { name: keyof typeof P }) {
  return <svg className="tc-icon" viewBox="0 0 24 24" aria-hidden="true">{P[name]}</svg>;
}

/** Вимпел напрямку: вісім крою й візерунків. Розрізняються формою, без кольору. */
const FLAG: ReactNode[] = [
  <><path className="tc-f1" d="M3 3h18l-6 9 6 9H3Z" /></>,
  <><path className="tc-f1" d="M3 3h18v18H3Z" /><path className="tc-f2" d="M12 3h9v18h-9Z" /></>,
  <><path className="tc-f1" d="M3 3l19 9-19 9Z" /></>,
  <><path className="tc-f1" d="M3 3h18v18H3Z" /><path className="tc-f2" d="M3 9h18v6H3Z" /></>,
  <><path className="tc-f1" d="M3 3h18v18H3Z" /><path className="tc-f2" d="M3 21 21 3v18Z" /></>,
  <><path className="tc-f1" d="M3 3h18v18H3Z" /><path className="tc-f2" d="M9 9h6v6H9Z" /></>,
  <><path className="tc-f1" d="M3 3h18l-5 9 5 9H3Z" /><path className="tc-f2" d="M3 3h6v18H3Z" /></>,
  <><path className="tc-f1" d="M3 3l19 9-19 9Z" /><path className="tc-f2" d="M3 8l9 4-9 4Z" /></>,
];

export function Pennant({ mark }: { mark: number | null }) {
  return (
    <svg className="tc-flag" viewBox="0 0 24 24" aria-hidden="true">
      {mark ? FLAG[(mark - 1) % FLAG.length] : <path className="tc-f0" d="M4 4h16v16H4Z" />}
    </svg>
  );
}

/** Тягарець: важка справа. Другим знаком є мокра смуга на самій дошці. */
export const Sinker = () => <svg className="tc-weight" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v5h-2.2l1.2 3h2l4 12H4l4-12h2l1.2-3H9Z" /></svg>;
