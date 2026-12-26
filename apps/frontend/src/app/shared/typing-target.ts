/** Inputs that only click: a key pressed on them is not text. */
const CLICK_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

/** A key pressed here is text (or picks a select's option), never a game hotkey. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !CLICK_INPUTS.has(target.type);
  return target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

/** A bare key press that may work the game: not text, not held down, not a browser shortcut, no blocking dialog open. */
export function isHotkeyPress(event: KeyboardEvent): boolean {
  return !(event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || isTypingTarget(event.target))
    && !document.querySelector('[aria-modal="true"]');
}
