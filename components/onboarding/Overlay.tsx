"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export function Overlay({ children, headingId, drawer = false, close }: {
  children: ReactNode; headingId: string; drawer?: boolean; close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={drawer ? "overlay drawer" : "overlay"}
      aria-labelledby={headingId}
      data-expanded={expanded}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
      }}
    >
      {drawer && <button type="button" className="sheet-grabber" aria-expanded={expanded}
        aria-label={expanded ? "Collapse sheet" : "Expand sheet"} onClick={() => setExpanded(!expanded)} />}
      {children}
    </dialog>
  );
}
