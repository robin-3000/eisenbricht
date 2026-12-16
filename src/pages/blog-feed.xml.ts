import type { APIRoute } from "astro";
import { getAllPosts, getSiteSettings } from "../lib/content";

function escXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const GET: APIRoute = async ({ site }) => {
  const baseUrl = (site?.toString() || "https://www.eisenbricht.com").replace(/\/$/, "");
  const [settings, posts] = await Promise.all([getSiteSettings(), getAllPosts()]);

  const items = posts
    .map((post) => {
      const link = `${baseUrl}/post/${encodeURIComponent(post.slug)}`;
      const pubDate = post.publishedAt ? new Date(post.publishedAt).toUTCString() : new Date().toUTCString();
      const cats = post.categories.map((c) => `<category>${escXml(c)}</category>`).join("");
      return `    <item>
      <title>${escXml(post.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escXml(post.excerpt || post.title)}</description>
      ${cats}
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escXml(settings.name)} – Berichte</title>
    <link>${baseUrl}/berichte</link>
    <description>${escXml(settings.tagline)}</description>
    <language>de</language>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
};
