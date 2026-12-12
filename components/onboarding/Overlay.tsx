"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

export function Overlay({ children, headingId, drawer = false, close }: {
  children: ReactNode; headingId: string; drawer?: boolean; close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={drawer ? "overlay drawer" : "overlay"}
      aria-labelledby={headingId}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
      }}
    >
      {children}
    </dialog>
  );
}
