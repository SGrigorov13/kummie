"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Plays the finished CSS animations inside once more when its link is pointed at or focused. */
export function ReplayOnHover({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = ref.current;
    const target = box?.closest("a") ?? box;
    if (!box || !target) return;
    const replay = () => {
      const moves = box.getAnimations({ subtree: true });
      // CSS animations that ended are no longer listed, so start them again through the styles.
      if (moves.some((m) => m.playState === "running")) return;
      box.dataset.replay = "";
      void box.offsetWidth;
      delete box.dataset.replay;
    };
    target.addEventListener("pointerenter", replay);
    target.addEventListener("focus", replay);
    return () => {
      target.removeEventListener("pointerenter", replay);
      target.removeEventListener("focus", replay);
    };
  }, []);
  return (
    <span ref={ref} className={className}>
      {children}
    </span>
  );
}
