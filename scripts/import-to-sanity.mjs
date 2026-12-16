#!/usr/bin/env node
/**
 * One-command Wix -> Sanity migration script for Eisenbricht.
 *
 * Usage:
 *   1. Set PUBLIC_SANITY_PROJECT_ID, PUBLIC_SANITY_DATASET, SANITY_API_TOKEN in .env
 *   2. Run: npm run sanity:import
 *
 * Uploads all unique images, MP3 audio tracks, and MP4 videos from ./wix-export/media
 * into Sanity Assets (cached in ./wix-export/raw/sanity-asset-cache.json so re-runs are instant),
 * then creates/updates all Posts, Events, Audio Pages, Static Pages, and Site Settings.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@sanity/client";

// Minimal .env loader (no extra dependency required)
const envPath = path.resolve(".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const projectId = process.env.PUBLIC_SANITY_PROJECT_ID;
const dataset = process.env.PUBLIC_SANITY_DATASET || "production";
const token = process.env.SANITY_API_TOKEN;

if (!projectId || !token) {
  console.error("Missing PUBLIC_SANITY_PROJECT_ID or SANITY_API_TOKEN in .env");
  process.exit(1);
}

const client = createClient({
  projectId,
  dataset,
  apiVersion: "2025-01-01",
  token,
  useCdn: false,
});

const dataPath = path.resolve("src/data/site-data.json");
const mediaRoot = path.resolve("wix-export/media");
const cachePath = path.resolve("wix-export/raw/sanity-asset-cache.json");

const siteData = JSON.parse(fs.readFileSync(dataPath, "utf8"));
const assetCache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : {};

function saveCache() {
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(assetCache, null, 2));
}

function key() {
  return crypto.randomBytes(6).toString("hex");
}

function safeId(prefix, slug) {
  const clean = slug
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${prefix}-${clean}`.slice(0, 120);
}

async function uploadAsset(type, subdir, filename) {
  if (!filename) return null;
  const cacheKey = `${type}:${subdir}/${filename}`;
  if (assetCache[cacheKey]) return assetCache[cacheKey];

  const filePath = path.join(mediaRoot, subdir, filename);
  if (!fs.existsSync(filePath)) {
    console.warn(`  [warn] missing local file: ${filePath}`);
    return null;
  }

  console.log(`  Uploading ${type}: ${subdir}/${filename}`);
  let uploadPath = filePath;
  let tempPath = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const stream = fs.createReadStream(uploadPath);
      const uploaded = await client.assets.upload(type, stream, { filename });
      assetCache[cacheKey] = uploaded._id;
      saveCache();
      if (tempPath && fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      return uploaded._id;
    } catch (err) {
      const status = err?.statusCode || err?.response?.statusCode;
      if (type === "image" && status === 422 && !tempPath) {
        // Re-encode quirky JPEG/PNG via macOS sips so libvips accepts it cleanly
        tempPath = path.join(os.tmpdir(), `sanity-clean-${crypto.randomBytes(4).toString("hex")}.jpg`);
        console.log(`  [re-encoding quirky image via sips]: ${filename}`);
        execFileSync("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", filePath, "--out", tempPath], {
          stdio: "ignore",
        });
        uploadPath = tempPath;
        continue;
      }
      if (attempt < 3) {
        console.warn(`  [retry ${attempt}/3] ${filename}: ${err?.message || err}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      if (tempPath && fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      throw err;
    }
  }
  return null;
}

/**
 * Convert a single inline HTML string (with <a>, <strong>, <em>, <br>) into Portable Text children & markDefs.
 */
function htmlInlineToPortableText(htmlStr) {
  const markDefs = [];
  const children = [];

  // Tokenize tags & text
  const tokens = htmlStr
    .replace(/<br\s*\/?>/gi, "\n")
    .split(/(<\/?(?:a|strong|em)[^>]*>)/gi)
    .filter(Boolean);

  const activeMarks = [];

  const decode = (s) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'");

  for (const tok of tokens) {
    if (/^<strong\b/i.test(tok)) {
      activeMarks.push("strong");
    } else if (/^<\/strong>/i.test(tok)) {
      const i = activeMarks.lastIndexOf("strong");
      if (i >= 0) activeMarks.splice(i, 1);
    } else if (/^<em\b/i.test(tok)) {
      activeMarks.push("em");
    } else if (/^<\/em>/i.test(tok)) {
      const i = activeMarks.lastIndexOf("em");
      if (i >= 0) activeMarks.splice(i, 1);
    } else if (/^<a\b/i.test(tok)) {
      const m = /href="([^"]+)"/i.exec(tok);
      if (m) {
        const mk = key();
        markDefs.push({ _key: mk, _type: "link", href: decode(m[1]) });
        activeMarks.push(mk);
      }
    } else if (/^<\/a>/i.test(tok)) {
      for (let i = activeMarks.length - 1; i >= 0; i--) {
        if (activeMarks[i] !== "strong" && activeMarks[i] !== "em") {
          activeMarks.splice(i, 1);
          break;
        }
      }
    } else {
      const text = decode(tok.replace(/<[^>]+>/g, ""));
      if (text) {
        children.push({
          _type: "span",
          _key: key(),
          text,
          marks: [...activeMarks],
        });
      }
    }
  }

  if (children.length === 0) {
    children.push({ _type: "span", _key: key(), text: "", marks: [] });
  }
  return { children, markDefs };
}

async function convertBlocks(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (b.type === "paragraph" || b.type === "heading" || b.type === "blockquote") {
      const style =
        b.type === "heading"
          ? b.level <= 2
            ? "h2"
            : "h3"
          : b.type === "blockquote"
            ? "blockquote"
            : "normal";
      const { children, markDefs } = htmlInlineToPortableText(b.html || b.text || "");
      out.push({
        _type: "block",
        _key: key(),
        style,
        markDefs,
        children,
      });
    } else if (b.type === "image") {
      const assetId = await uploadAsset("image", "images", b.filename);
      if (assetId) {
        out.push({
          _type: "image",
          _key: key(),
          alt: b.alt || "",
          asset: { _type: "reference", _ref: assetId },
        });
      }
    } else if (b.type === "video") {
      const assetId = await uploadAsset("file", "video", b.filename);
      if (assetId) {
        out.push({
          _type: "videoAsset",
          _key: key(),
          file: { _type: "file", asset: { _type: "reference", _ref: assetId } },
        });
      }
    } else if (b.type === "embed" && b.url) {
      out.push({
        _type: "embed",
        _key: key(),
        provider: b.provider || "iframe",
        url: b.url,
        ...(b.vimeoId ? { vimeoId: b.vimeoId } : {}),
      });
    }
  }
  return out;
}

async function main() {
  console.log(`Importing Eisenbricht into Sanity project ${projectId} (${dataset})...`);

  // 1. Site Settings
  await client.createOrReplace({
    _id: "siteSettings",
    _type: "siteSettings",
    name: siteData.site.name,
    tagline: siteData.site.tagline,
    footerTagline: siteData.site.footerTagline,
    email: siteData.site.email,
    instagram: siteData.site.instagram,
    facebook: siteData.site.facebook,
  });
  console.log("✓ Site settings imported");

  // 2. Posts
  const featuredSet = new Set(siteData.site.featuredPostSlugs || []);
  for (const post of siteData.posts) {
    console.log(`Post: ${post.slug}`);
    const coverRef = await uploadAsset("image", "images", post.coverFilename);
    const body = await convertBlocks(post.blocks);
    await client.createOrReplace({
      _id: safeId("post", post.slug),
      _type: "post",
      title: post.title,
      slug: { _type: "slug", current: post.slug },
      author: post.author,
      publishedAt: post.publishedAt || undefined,
      updatedAt: post.updatedAt || undefined,
      readingTime: post.readingTime || 2,
      categories: post.categories || ["Archive"],
      featured: featuredSet.has(post.slug),
      excerpt: post.excerpt || "",
      ...(coverRef ? { coverImage: { _type: "image", asset: { _type: "reference", _ref: coverRef } } } : {}),
      body,
    });
  }
  console.log(`✓ ${siteData.posts.length} posts imported`);

  // 3. Events
  for (const ev of siteData.events) {
    console.log(`Event: ${ev.slug}`);
    const posterRef = await uploadAsset("image", "images", ev.posterFilename);
    const body = await convertBlocks(ev.blocks);
    await client.createOrReplace({
      _id: safeId("event", ev.slug),
      _type: "event",
      title: ev.title,
      slug: { _type: "slug", current: ev.slug },
      subtitle: ev.subtitle || "",
      dateLabel: ev.dateLabel || "",
      dateSort: ev.dateSort || undefined,
      location: ev.location || "",
      locationUrl: ev.locationUrl || undefined,
      status: ev.status || "past",
      ...(posterRef ? { posterImage: { _type: "image", asset: { _type: "reference", _ref: posterRef } } } : {}),
      body,
    });
  }
  console.log(`✓ ${siteData.events.length} events imported`);

  // 4. Audio Pages
  for (const ap of Object.values(siteData.audioPages)) {
    console.log(`Audio Page: ${ap.slug}`);
    const tracks = [];
    for (const tr of ap.tracks) {
      const audioRef = await uploadAsset("file", "audio", tr.filename);
      if (audioRef) {
        tracks.push({
          _key: key(),
          label: tr.label,
          audioFile: { _type: "file", asset: { _type: "reference", _ref: audioRef } },
        });
      }
    }
    await client.createOrReplace({
      _id: safeId("audioPage", ap.slug),
      _type: "audioPage",
      title: ap.title,
      slug: { _type: "slug", current: ap.slug },
      subtitle: ap.subtitle || "",
      relatedEventSlug: ap.relatedEventSlug || undefined,
      relatedPostSlug: ap.relatedPostSlug || undefined,
      tracks,
    });
  }
  console.log("✓ Audio pages imported");

  // 5. Static Pages (About, Impressum)
  for (const pg of Object.values(siteData.pages)) {
    console.log(`Page: ${pg.slug}`);
    const body = await convertBlocks(pg.blocks);
    await client.createOrReplace({
      _id: safeId("page", pg.slug),
      _type: "sitePage",
      title: pg.title,
      slug: { _type: "slug", current: pg.slug },
      body,
    });
  }
  console.log("✓ Static pages imported");
  console.log("\nAll Eisenbricht content & media successfully migrated to Sanity!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
