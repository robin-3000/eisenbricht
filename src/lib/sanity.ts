import { createClient, type SanityClient } from "@sanity/client";
import imageUrlBuilder from "@sanity/image-url";

// Public Sanity project ID (safe default fallback so Vercel builds always resolve Sanity CDN assets)
const projectId = import.meta.env.PUBLIC_SANITY_PROJECT_ID || "k6bx25q4";
const dataset = import.meta.env.PUBLIC_SANITY_DATASET || "production";
const apiVersion = import.meta.env.PUBLIC_SANITY_API_VERSION || "2025-01-01";

export const isSanityConfigured = Boolean(projectId && projectId !== "REPLACE_WITH_PROJECT_ID");

export const sanityClient: SanityClient | null = isSanityConfigured
  ? createClient({
      projectId,
      dataset,
      apiVersion,
      useCdn: true,
    })
  : null;

const builder = sanityClient ? imageUrlBuilder(sanityClient) : null;

export function sanityImageUrl(source: unknown, width = 1600): string {
  if (!builder || !source) return "";
  try {
    return builder.image(source as never).auto("format").fit("max").width(width).quality(85).url();
  } catch {
    return "";
  }
}
