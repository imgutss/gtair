/** A destructive action that asks twice in its own button instead of the browser's native
 * confirm(): the first click arms it (the label becomes the question), a second click inside
 * `timeoutMs` runs it, and the arm lapses back to the plain label after the timeout. Native
 * confirm() is a blocking browser dialog: in a fullscreen game it may never be answered — an
 * automated browser auto-dismisses it, so the click silently does nothing (that is how the
 * New Game button broke: its handler returned on confirm()'s false) — and on a phone it
 * leaves the game for a system prompt. Returns a disarm function that restores the plain
 * label (call it when the menu closes, if the caller has that hook). */
export function twoStepConfirm(button: Pick<HTMLButtonElement, 'textContent' | 'onclick'>, label: string, options: { confirmLabel: string; timeoutMs?: number; onConfirm: () => void }): () => void {
  let armed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const disarm = () => {
    armed = false;
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    button.textContent = label;
  };
  button.onclick = () => {
    if (!armed) {
      armed = true;
      button.textContent = options.confirmLabel;
      timer = setTimeout(disarm, options.timeoutMs ?? 6000);
      return;
    }
    disarm();
    options.onConfirm();
  };
  return disarm;
}
