import type { PreviewFrame } from "@/components/discovery/MotionPreview";

const catalog = "https://social-catalog-static.oriane.xyz";

function poster(handle: string, id: string, platform: "tiktok" | "youtube" = "tiktok"): PreviewFrame {
  return { url: `${catalog}/oriane-contents/${platform}/${id}/thumbnail.webp`, credit: `@${handle} · ${platform === "tiktok" ? "TikTok" : "YouTube"}` };
}

function keyframes(handle: string, platform: "tiktok" | "youtube", id: string, files: string[]): PreviewFrame[] {
  const credit = `@${handle} · ${platform === "tiktok" ? "TikTok" : "YouTube"}`;
  return files.map((file) => ({ url: `${catalog}/oriane-frames/${platform}/${id}/${file}.webp`, credit }));
}

export const starters = [
  {
    title: "Date night",
    prompt: "Find an unforgettable date night that goes beyond the usual dinner and drinks.",
    frames: [
      poster("iamfiona2pt0", "7717822019957460255"),
      poster("samenamecouple", "7717972676068887830"),
      poster("faithamin1", "7717761631152770317"),
    ],
  },
  {
    title: "Unforgettable night",
    prompt: "Plan an unforgettable night out with live music or an immersive experience.",
    frames: keyframes("rnbsundaysbali", "tiktok", "7701623616353471762", [
      "3_6.63.8dc95239040b88979b4d453ff8d610c6.2866276_2896909",
      "8_13.60.8dc95239040b88979b4d453ff8d610c6.2985316_3019295",
      "13_20.40.8dc95239040b88979b4d453ff8d610c6.3113848_3134417",
    ]),
  },
  {
    title: "Learn how to cook",
    prompt: "I want to learn how to make authentic Japanese ramen at home.",
    frames: [
      ...keyframes("foxmaskdaze", "tiktok", "7705461521509272845", [
        "8_8.40.33d59d55a48a35e8ce89f9a39942f659.315266_369557",
        "21_22.23.33d59d55a48a35e8ce89f9a39942f659.1281688_1388425",
      ]),
      poster("rionsfood", "7711358305167281422"),
    ],
  },
  {
    title: "Where to go today",
    prompt: "Help me find somewhere interesting to go today, like a local cultural show or an indoor attraction.",
    frames: keyframes("otw_melali", "tiktok", "7713911299184332050", [
      "7_8.03.73d10934bc46a66be145eb4eb7fdd0c2.59026_103553",
      "13_18.00.73d10934bc46a66be145eb4eb7fdd0c2.336906_387551",
      "21_42.00.73d10934bc46a66be145eb4eb7fdd0c2.721508_761715",
    ]),
  },
  {
    title: "Your weekend plans",
    prompt: "Help me plan something fun and unexpected to do this weekend with friends, like mini golf or a food market.",
    frames: [
      poster("thehungrylonghorn", "7717453846783577375"),
      poster("disinihade95", "Q-U_TP5U74Y", "youtube"),
    ],
  },
];
