"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import { BottomNav } from "./BottomNav";
import { useGlassTint } from "./useGlassTint";

const key = "outthere:desktop-layout";
const eventName = "outthere:layout-change";
let fallbackLayout = "phone";

function getLayout() {
  try { return localStorage.getItem(key) ?? fallbackLayout; } catch { return fallbackLayout; }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(eventName, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(eventName, listener);
  };
}

export function DeviceStage({ children }: { children: ReactNode }) {
  const layout = useSyncExternalStore(subscribe, getLayout, () => "phone");
  const tint = useGlassTint();
  const screen = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [inlineTitle, setInlineTitle] = useState("");
  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    let previous = element.scrollTop;
    function track() {
      if (!element) return;
      const top = Math.max(0, element.scrollTop);
      const title = element.querySelector("h1");
      const edge = element.getBoundingClientRect().top + (parseFloat(getComputedStyle(element).paddingTop) || 0);
      setInlineTitle(top > 32 && title && title.getBoundingClientRect().bottom < edge + 13 ? title.textContent ?? "" : "");
      if (top < 32) setCompact(false);
      else if (Math.abs(top - previous) >= 12) setCompact(top > previous);
      else return;
      previous = top;
    }
    const observer = new MutationObserver(track);
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    element.addEventListener("scroll", track, { passive: true });
    return () => { observer.disconnect(); element.removeEventListener("scroll", track); };
  }, []);
  function select(value: string) {
    fallbackLayout = value;
    try { localStorage.setItem(key, value); } catch {}
    window.dispatchEvent(new Event(eventName));
  }
  return (
    <div className="studio-stage" data-layout={layout} style={{ "--glass-tint": `${60 + tint * .38}%` } as CSSProperties}>
      <div className="layout-picker liquid-glass" role="group" aria-label="Desktop layout">
        <button type="button" aria-pressed={layout === "phone"} onClick={() => select("phone")}>iPhone</button>
        <button type="button" aria-pressed={layout === "full"} onClick={() => select("full")}>Full layout</button>
      </div>
      <div className="phone-frame">
        <div className="phone-screen">
          <div className="device-status" aria-hidden="true">
            <span>9:41</span><i className="device-island" />
            <svg viewBox="0 0 58 15" width="58" height="15" fill="currentColor">
              <path d="M1 10h3v4H1zm5-3h3v7H6zm5-3h3v10h-3zm5-3h3v13h-3z"/>
              <path d="M24 5a9 9 0 0 1 12 0l-1.5 1.5a7 7 0 0 0-9 0zm3 3a5 5 0 0 1 6 0l-3 3z"/>
              <rect x="40" y="3" width="15" height="9" rx="2" fill="none" stroke="currentColor"/>
              <rect x="42" y="5" width="11" height="5" rx="1"/><path d="M56 5h2v5h-2z"/>
            </svg>
          </div>
          <div className="screen-scroll" id="screen-scroll" ref={screen}>{children}</div>
          <div className="inline-nav liquid-glass" aria-hidden="true" data-visible={!!inlineTitle}>{inlineTitle}</div>
          <BottomNav compact={compact} />
          <div className="device-home" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
