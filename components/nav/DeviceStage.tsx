"use client";

import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { BottomNav } from "./BottomNav";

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
  function select(value: string) {
    fallbackLayout = value;
    try { localStorage.setItem(key, value); } catch {}
    window.dispatchEvent(new Event(eventName));
  }
  return (
    <div className="studio-stage" data-layout={layout}>
      <div className="layout-picker" role="group" aria-label="Desktop layout">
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
          <div className="screen-scroll" id="screen-scroll">{children}</div>
          <BottomNav />
          <div className="device-home" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
