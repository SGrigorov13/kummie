"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

/**
 * A panel over the page on the browser's own <dialog>: focus stays inside, Esc closes it and focus
 * goes back to the button that opened it. Following a link inside closes it too.
 */
export function Sheet({
  open,
  onClose,
  label,
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open === open) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open]);

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    const target = event.target as Element;
    if (target === ref.current || target.closest("a")) onClose();
  }

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- links and Esc work from the keyboard
    <dialog ref={ref} className={`sheet ${className}`} aria-label={label} onClose={onClose} onClick={onClick}>
      {open ? children : null}
    </dialog>
  );
}
