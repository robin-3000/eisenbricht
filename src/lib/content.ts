import { toHTML } from "@portabletext/to-html";
import localData from "../data/site-data.json";
import { isSanityConfigured, sanityClient, sanityImageUrl } from "./sanity";

export interface ContentBlock {
  type: "heading" | "paragraph" | "blockquote" | "image" | "video" | "embed";
  level?: number;
  html?: string;
  text?: string;
  src?: string;
  filename?: string;
  alt?: string;
  provider?: string;
  url?: string;
  vimeoId?: string;
  poster?: string;
}

export interface PostItem {
  slug: string;
  title: string;
  author: string;
  publishedAt: string;
  updatedAt?: string;
  readingTime: number;
  categories: string[];
  featured?: boolean;
  excerpt: string;
  coverImage: string;
  blocks: ContentBlock[];
}

export interface EventItem {
  slug: string;
  title: string;
  subtitle: string;
  dateLabel: string;
  dateSort: string;
  location: string;
  locationUrl?: string;
  status: "upcoming" | "past";
  posterImage: string;
  blocks: ContentBlock[];
}

export interface AudioTrack {
  label: string;
  src: string;
  filename?: string;
}

export interface AudioPageData {
  slug: string;
  title: string;
  subtitle: string;
  relatedEventSlug?: string;
  relatedPostSlug?: string;
  tracks: AudioTrack[];
}

export interface StaticPageData {
  slug: string;
  title: string;
  blocks: ContentBlock[];
}

export interface SiteSettings {
  name: string;
  tagline: string;
  footerTagline: string;
  email: string;
  instagram: string;
  facebook: string;
  featuredPostSlugs: string[];
}

function normalizeContactEmail(str?: string): string {
  return (str || "").replaceAll("contact.eisenbricht@gmail.com", "contact@eisenbricht.com");
}

function portableTextToBlocks(ptBlocks: any[] = []): ContentBlock[] {
  const out: ContentBlock[] = [];
  for (const node of ptBlocks) {
    if (!node) continue;
    if (node._type === "block") {
      const rendered = toHTML([node], {
        components: {
          marks: {
            link: ({ children, value }) => {
              const href = normalizeContactEmail(value?.href || "#");
              const ext = href.startsWith("http") ? ' target="_blank" rel="noopener noreferrer"' : "";
              return `<a href="${href}"${ext}>${children}</a>`;
            },
          },
        },
      });
      const inner = normalizeContactEmail(
        rendered.replace(/^<(?:p|h[1-6]|blockquote)[^>]*>|<\/(?:p|h[1-6]|blockquote)>$/gi, "")
      );
      const text = inner.replace(/<[^>]+>/g, "").trim();
      if (!text) continue;
      if (node.style === "h2" || node.style === "h3") {
        out.push({ type: "heading", level: node.style === "h2" ? 2 : 3, html: inner, text });
      } else if (node.style === "blockquote") {
        out.push({ type: "blockquote", html: inner, text });
      } else {
        out.push({ type: "paragraph", html: inner, text });
      }
    } else if (node._type === "image") {
      const src = sanityImageUrl(node, 1800);
      if (src) {
        out.push({ type: "image", src, alt: node.alt || "" });
      }
    } else if (node._type === "videoAsset" && node.fileUrl) {
      out.push({ type: "video", src: node.fileUrl });
    } else if (node._type === "embed" && node.url) {
      out.push({
        type: "embed",
        provider: node.provider || "iframe",
        url: node.url,
        vimeoId: node.vimeoId,
      });
    }
  }
  return out;
}

let cachedSettings: SiteSettings | null = null;
let cachedPosts: PostItem[] | null = null;
let cachedEvents: EventItem[] | null = null;

export async function getSiteSettings(): Promise<SiteSettings> {
  if (cachedSettings) return cachedSettings;
  if (isSanityConfigured && sanityClient) {
    try {
      const doc = await sanityClient.fetch(`*[_type == "siteSettings"][0]`);
      if (doc) {
        cachedSettings = {
          name: doc.name || localData.site.name,
          tagline: doc.tagline || localData.site.tagline,
          footerTagline: doc.footerTagline || localData.site.footerTagline,
          email: normalizeContactEmail(doc.email || localData.site.email),
          instagram: doc.instagram || localData.site.instagram,
          facebook: doc.facebook || localData.site.facebook,
          featuredPostSlugs: localData.site.featuredPostSlugs,
        };
        return cachedSettings;
      }
    } catch {
      // Fallback to local data
    }
  }
  cachedSettings = localData.site as SiteSettings;
  return cachedSettings;
}

export async function getAllPosts(): Promise<PostItem[]> {
  if (cachedPosts) return cachedPosts;
  if (isSanityConfigured && sanityClient) {
    try {
      const docs = await sanityClient.fetch(
        `*[_type == "post"] | order(publishedAt desc) {
          title,
          "slug": slug.current,
          author,
          publishedAt,
          updatedAt,
          readingTime,
          categories,
          featured,
          excerpt,
          coverImage,
          body[]{
            ...,
            _type == "videoAsset" => { ..., "fileUrl": file.asset->url }
          }
        }`
      );
      if (Array.isArray(docs) && docs.length > 0) {
        cachedPosts = docs.map((d: any) => ({
          slug: d.slug,
          title: d.title,
          author: d.author || "Eisenbricht",
          publishedAt: d.publishedAt || "",
          updatedAt: d.updatedAt || "",
          readingTime: d.readingTime || 2,
          categories: d.categories || ["Archive"],
          featured: Boolean(d.featured),
          excerpt: d.excerpt || "",
          coverImage: d.coverImage ? sanityImageUrl(d.coverImage, 1600) : "",
          blocks: portableTextToBlocks(d.body || []),
        }));
        return cachedPosts;
      }
    } catch {
      // Fallback to local data
    }
  }
  const featuredSet = new Set(localData.site.featuredPostSlugs);
  cachedPosts = (localData.posts as PostItem[]).map((p) => ({
    ...p,
    featured: featuredSet.has(p.slug),
  }));
  return cachedPosts;
}

export async function getFeaturedPosts(): Promise<PostItem[]> {
  const posts = await getAllPosts();
  const featured = posts.filter((p) => p.featured);
  return featured.length > 0 ? featured.slice(0, 3) : posts.slice(0, 3);
}

export async function getPostsByCategory(category: "Waiting" | "Archive"): Promise<PostItem[]> {
  const posts = await getAllPosts();
  return posts.filter((p) => p.categories.includes(category));
}

export async function getAllEvents(): Promise<EventItem[]> {
  if (cachedEvents) return cachedEvents;
  if (isSanityConfigured && sanityClient) {
    try {
      const docs = await sanityClient.fetch(
        `*[_type == "event"] | order(dateSort desc) {
          title,
          "slug": slug.current,
          subtitle,
          dateLabel,
          dateSort,
          location,
          locationUrl,
          status,
          posterImage,
          body
        }`
      );
      if (Array.isArray(docs) && docs.length > 0) {
        cachedEvents = docs.map((d: any) => ({
          slug: d.slug,
          title: d.title,
          subtitle: d.subtitle || "",
          dateLabel: d.dateLabel || "",
          dateSort: d.dateSort || "",
          location: d.location || "",
          locationUrl: d.locationUrl || "",
          status: d.status === "upcoming" ? "upcoming" : "past",
          posterImage: d.posterImage ? sanityImageUrl(d.posterImage, 1400) : "",
          blocks: portableTextToBlocks(d.body || []),
        }));
        return cachedEvents;
      }
    } catch {
      // Fallback to local data
    }
  }
  cachedEvents = localData.events as EventItem[];
  return cachedEvents;
}

export async function getAudioPage(slug: string): Promise<AudioPageData> {
  if (isSanityConfigured && sanityClient) {
    try {
      const doc = await sanityClient.fetch(
        `*[_type == "audioPage" && slug.current == $slug][0]{
          title,
          "slug": slug.current,
          subtitle,
          relatedEventSlug,
          relatedPostSlug,
          tracks[]{ label, "src": audioFile.asset->url }
        }`,
        { slug }
      );
      if (doc && doc.tracks?.length) {
        return doc as AudioPageData;
      }
    } catch {
      // Fallback to local data
    }
  }
  return (localData.audioPages as Record<string, AudioPageData>)[slug];
}

export async function getStaticPage(slug: "about" | "impressum"): Promise<StaticPageData> {
  if (isSanityConfigured && sanityClient) {
    try {
      const doc = await sanityClient.fetch(
        `*[_type == "sitePage" && slug.current == $slug][0]{
          title,
          "slug": slug.current,
          body
        }`,
        { slug }
      );
      if (doc) {
        return {
          slug: doc.slug,
          title: doc.title,
          blocks: portableTextToBlocks(doc.body || []),
        };
      }
    } catch {
      // Fallback to local data
    }
  }
  return (localData.pages as Record<string, StaticPageData>)[slug];
}

export function formatDateDE(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("de-CH", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return iso;
  }
}

export function formatDateEN(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return iso;
  }
}

export function formatYear(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})/.exec(iso);
  return m ? m[1] : "";
}

export interface ArchiveEntry {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  dateSort: string;
  dateDisplay: string;
  year: string;
  group: "waiting" | "texts" | "exhibitions";
  kindLabel: string;
  image: string;
  metaExtra?: string;
  searchBlob: string;
}

export async function getArchiveEntries(): Promise<ArchiveEntry[]> {
  const [posts, events] = await Promise.all([getAllPosts(), getAllEvents()]);

  const postEntries: ArchiveEntry[] = posts
    // Keep /post/layers-warstwy_de accessible via URL & language link without duplicating the main card
    .filter((p) => p.slug !== "layers-warstwy_de")
    .map((p) => {
      const isWaiting = p.categories.includes("Waiting");
      const hasVideo = p.blocks.some((b) => b.type === "video" || b.provider === "vimeo");
      const hasAudio =
        p.slug.includes("audioguide") ||
        p.slug.includes("time-crawls") ||
        p.blocks.some((b) => b.provider === "soundcloud" || b.provider === "bandcamp");
      const mediaTag = hasVideo ? "video" : hasAudio ? "audio" : `${p.readingTime} min read`;
      return {
        id: `post:${p.slug}`,
        href: `/post/${p.slug}`,
        title: p.title,
        subtitle: p.excerpt || "",
        dateSort: p.publishedAt || "2023-01-01",
        dateDisplay: formatDateEN(p.publishedAt),
        year: formatYear(p.publishedAt) || "2023",
        group: isWaiting ? "waiting" : "texts",
        kindLabel: isWaiting ? "issue: waiting" : "texts & media",
        image: p.coverImage || "",
        metaExtra: mediaTag,
        searchBlob: `${p.title} ${p.excerpt} ${p.author} ${p.categories.join(" ")} ${mediaTag}`.toLowerCase(),
      };
    });

  const eventEntries: ArchiveEntry[] = events.map((ev) => ({
    id: `event:${ev.slug}`,
    href: `/${ev.slug}`,
    title: ev.title,
    subtitle: [ev.subtitle, ev.location].filter(Boolean).join(" — "),
    dateSort: ev.dateSort || "2021-01-01",
    dateDisplay: ev.dateLabel,
    year: formatYear(ev.dateSort) || "2021",
    group: "exhibitions",
    kindLabel: "exhibition / event",
    image: ev.posterImage || "",
    metaExtra: ev.location || "",
    searchBlob: `${ev.title} ${ev.subtitle} ${ev.location} ${ev.dateLabel} exhibition event`.toLowerCase(),
  }));

  return [...postEntries, ...eventEntries].sort((a, b) => (b.dateSort || "").localeCompare(a.dateSort || ""));
}
