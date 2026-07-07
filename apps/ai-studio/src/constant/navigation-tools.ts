import { ImageIcon, Images, Sparkles } from "lucide-react";

export const navigationTools = [
    {
        slug: "canvas",
        label: "AI Studio",
        icon: Sparkles,
    },
    {
        slug: "prompts",
        label: "画廊",
        icon: ImageIcon,
    },
    {
        slug: "assets",
        label: "我的素材",
        icon: Images,
    },
] as const;

export type NavigationToolSlug = (typeof navigationTools)[number]["slug"];
