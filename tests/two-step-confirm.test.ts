import { expect, test, vi } from 'vitest';
import { twoStepConfirm } from '../src/ui/twoStepConfirm';

function fakeButton(label = 'New Game') {
  return { textContent: label, onclick: null as ((...args: any[]) => void) | null };
}
function click(button: ReturnType<typeof fakeButton>) {
  (button.onclick as unknown as () => void)?.();
}

test('two-step confirm arms on the first click and runs on the second', () => {
  vi.useFakeTimers();
  try {
    const button = fakeButton();
    const onConfirm = vi.fn();
    twoStepConfirm(button as any, 'New Game', { confirmLabel: 'Are you sure?', onConfirm });
    click(button);
    expect(button.textContent).toBe('Are you sure?');
    expect(onConfirm).not.toHaveBeenCalled();
    click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(button.textContent).toBe('New Game');
  } finally { vi.useRealTimers(); }
});

test('two-step confirm lapses back to the plain label after the timeout', () => {
  vi.useFakeTimers();
  try {
    const button = fakeButton();
    const onConfirm = vi.fn();
    twoStepConfirm(button as any, 'New Game', { confirmLabel: 'Are you sure?', timeoutMs: 6000, onConfirm });
    click(button);
    expect(button.textContent).toBe('Are you sure?');
    vi.advanceTimersByTime(5999);
    expect(button.textContent).toBe('Are you sure?');
    vi.advanceTimersByTime(1);
    expect(button.textContent).toBe('New Game');
    // A click after the lapse arms again instead of confirming.
    click(button);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(button.textContent).toBe('Are you sure?');
  } finally { vi.useRealTimers(); }
});

test('two-step confirm disarm restores the label without running', () => {
  vi.useFakeTimers();
  try {
    const button = fakeButton();
    const onConfirm = vi.fn();
    const disarm = twoStepConfirm(button as any, 'New Game', { confirmLabel: 'Are you sure?', onConfirm });
    click(button);
    disarm();
    expect(button.textContent).toBe('New Game');
    expect(onConfirm).not.toHaveBeenCalled();
    // The lapsed timer does not fire later.
    vi.advanceTimersByTime(60000);
    expect(button.textContent).toBe('New Game');
  } finally { vi.useRealTimers(); }
});
