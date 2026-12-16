"use client";

import { useEffect, useRef, useState } from "react";
import type { SocialContent } from "@/lib/contracts";
import { webUrl } from "./ContentAttribution";

type EmbedPost = Pick<SocialContent, "platform" | "embedUrl">;
const tiktokChrome = ["progress_bar", "play_button", "volume_control", "fullscreen_button",
  "timestamp", "music_info", "description", "rel", "native_context_menu", "closed_caption"];

type YouTubePlayer = {
  mute: () => void;
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
};
type YouTubeAPI = {
  Player: new (
    element: HTMLIFrameElement,
    options: { events: {
      onReady: (event: { target: YouTubePlayer }) => void;
      onStateChange: (event: { data: number }) => void;
      onError: () => void;
      onAutoplayBlocked: () => void;
    } },
  ) => YouTubePlayer;
};

let youtube: Promise<YouTubeAPI> | undefined;

function getYouTube() {
  const host = window as Window & { YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void };
  if (host.YT?.Player) return Promise.resolve(host.YT);
  youtube ??= new Promise<YouTubeAPI>((resolve, reject) => {
    const previous = host.onYouTubeIframeAPIReady;
    host.onYouTubeIframeAPIReady = () => {
      if (host.YT?.Player) resolve(host.YT);
      previous?.();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => reject(new Error("YouTube player unavailable"));
    document.head.append(script);
  });
  return youtube;
}

export function reelEmbedUrl(content: EmbedPost, preview = false) {
  const source = webUrl(content.embedUrl);
  if (!source) return null;
  const url = new URL(source);
  if (content.platform === "tiktok" && ["tiktok.com", "www.tiktok.com"].includes(url.hostname)
    && /^\/player\/v1\/\d+$/.test(url.pathname)) {
    url.searchParams.set("autoplay", preview ? "1" : "0");
    url.searchParams.set("loop", preview ? "1" : "0");
    url.searchParams.set("force_muted", "1");
    url.searchParams.set("controls", "0");
    tiktokChrome.forEach((name) => url.searchParams.set(name, "0"));
  } else if (content.platform === "youtube" && ["youtube.com", "www.youtube.com", "www.youtube-nocookie.com"].includes(url.hostname)
    && /^\/embed\/[\w-]{11}$/.test(url.pathname)) {
    url.searchParams.set("autoplay", preview ? "1" : "0");
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("controls", "0");
    url.searchParams.set("playsinline", "1");
    url.searchParams.set("mute", "1");
    url.searchParams.set("cc_load_policy", "0");
    url.searchParams.set("iv_load_policy", "3");
    url.searchParams.set("disablekb", "1");
    if (preview) {
      url.searchParams.set("loop", "1");
      url.searchParams.set("playlist", url.pathname.split("/").pop()!);
    }
    if (typeof window !== "undefined") url.searchParams.set("origin", window.location.origin);
  } else {
    return null;
  }
  return url.href;
}

export function ReelEmbed({ platform, title, source, active }: {
  platform: SocialContent["platform"]; title: string; source: string; active: boolean;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [player, setPlayer] = useState<{ play: () => void; pause: () => void }>();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const frame = iframe.current;
    if (!frame) return;
    if (platform === "youtube") {
      let disposed = false;
      let youtubePlayer: YouTubePlayer | undefined;
      void getYouTube().then((api) => {
        if (disposed) return;
        youtubePlayer = new api.Player(frame, { events: {
          onReady: ({ target }) => {
            if (!disposed) setPlayer({ play: () => { target.mute(); target.playVideo(); }, pause: () => target.pauseVideo() });
          },
          onStateChange: ({ data }) => {
            if (!disposed && data !== 3) setPlaying(data === 1);
          },
          onError: () => { if (!disposed) setPlaying(false); },
          onAutoplayBlocked: () => { if (!disposed) setPlaying(false); },
        } });
      }).catch(() => { if (!disposed) setPlaying(false); });
      return () => {
        disposed = true;
        youtubePlayer?.destroy();
      };
    }
    const origin = new URL(source).origin;
    const send = (type: string) => frame.contentWindow?.postMessage({ "x-tiktok-player": true, type }, origin);
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== origin || event.data?.["x-tiktok-player"] !== true) return;
      if (event.data.type === "onPlayerReady") setPlayer({ play: () => send("play"), pause: () => send("pause") });
      if (event.data.type === "onStateChange" && event.data.value !== 3) setPlaying(event.data.value === 1);
      if (event.data.type === "onPlayerError") setPlaying(false);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [platform, source]);

  useEffect(() => {
    if (active) player?.play();
    else player?.pause();
  }, [active, player]);

  return <iframe ref={iframe} src={source} title={title} aria-hidden="true"
    data-playing={active && playing} tabIndex={-1} allow="autoplay; encrypted-media; picture-in-picture"
    referrerPolicy="strict-origin-when-cross-origin" />;
}
