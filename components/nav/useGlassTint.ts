"use client";

import { useSyncExternalStore } from "react";

const key = "outthere:glass-tint";
const event = "outthere:glass-tint-change";
const initial = 65;
let fallback = initial;

function read() {
  try {
    const raw = localStorage.getItem(key);
    const tint = raw === null ? fallback : Number(raw);
    return Number.isFinite(tint) ? Math.max(0, Math.min(100, tint)) : initial;
  } catch { return fallback; }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(event, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(event, listener);
  };
}

export function setGlassTint(tint: number) {
  fallback = tint;
  try { localStorage.setItem(key, String(tint)); } catch {}
  window.dispatchEvent(new Event(event));
}

export function useGlassTint() {
  return useSyncExternalStore(subscribe, read, () => initial);
}
