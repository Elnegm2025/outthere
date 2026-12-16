import Link from "next/link";
import type { ReactNode } from "react";
import { BottomNav } from "./BottomNav";

export function DeviceStage({ children }: { children: ReactNode }) {
  return (
    <div className="studio-stage">
      <aside className="stage-editorial" aria-label="About OUTTHERE">
        <Link className="stage-brand" href="/">OUTTHERE<span aria-hidden="true">✦</span></Link>
        <p className="stage-kicker">The social discovery studio</p>
        <p className="stage-headline">Follow your<br /><em>curiosity.</em></p>
        <p className="stage-description">Whatever you’re looking for, find it through real people.</p>
        <div className="stage-index">01 <span /> DISCOVER WITH INTENT</div>
      </aside>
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
      <p className="stage-sidenote">REAL POSTS <span /> PERSONAL PLANS</p>
    </div>
  );
}
