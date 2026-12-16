const catalog = "https://social-catalog-static.oriane.xyz";

function preview(platform: "tiktok" | "youtube", id: string, handle: string, portrait = platform === "tiktok") {
  return {
    platform,
    portrait,
    embedUrl: platform === "tiktok" ? `https://www.tiktok.com/player/v1/${id}` : `https://www.youtube-nocookie.com/embed/${id}`,
    poster: `${catalog}/oriane-contents/${platform}/${id}/thumbnail.webp`,
    credit: `@${handle} · ${platform === "tiktok" ? "TikTok" : "YouTube"}`,
  };
}

export const starters = [
  {
    title: "Date night",
    prompt: "Find an unforgettable date night that goes beyond the usual dinner and drinks.",
    ...preview("tiktok", "7717822019957460255", "iamfiona2pt0"),
  },
  {
    title: "Unforgettable night",
    prompt: "Plan an unforgettable night out with live music or an immersive experience.",
    ...preview("tiktok", "7673071785981562130", "torilevett"),
  },
  {
    title: "Learn how to cook",
    prompt: "I want to learn how to make authentic Japanese ramen at home.",
    ...preview("tiktok", "7711358305167281422", "rionsfood"),
  },
  {
    title: "Where to go today",
    prompt: "Help me find somewhere interesting to go today, like a local cultural show or an indoor attraction.",
    ...preview("tiktok", "7713911299184332050", "otw_melali"),
    poster: `${catalog}/oriane-frames/tiktok/7713911299184332050/13_18.00.73d10934bc46a66be145eb4eb7fdd0c2.336906_387551.webp`,
  },
  {
    title: "Your weekend plans",
    prompt: "Help me plan something fun and unexpected to do this weekend with friends, like mini golf or a food market.",
    ...preview("youtube", "Q-U_TP5U74Y", "disinihade95", true),
  },
];
