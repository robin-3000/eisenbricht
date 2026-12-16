#!/usr/bin/env python3
"""
Build a clean, structured site-data.json from the exported Wix HTML/JSON files.
Preserves exact URLs, categories, inline images, MP4 videos, embeds, galleries,
and clean rich-text blocks (ready for both Astro rendering and Sanity Portable Text import).
"""
import html
import json
import re
import shutil
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

ROOT = Path("/Users/robinlutolf/.gemini/antigravity/scratch/eisenbricht")
RAW = ROOT / "wix-export" / "raw"
MEDIA = ROOT / "wix-export" / "media"
DATA_DIR = ROOT / "src" / "data"
BRAND_DIR = ROOT / "public" / "brand"

DATA_DIR.mkdir(parents=True, exist_ok=True)
BRAND_DIR.mkdir(parents=True, exist_ok=True)

# Copy core brand assets into public/brand/ (small PNG/JPG files, safe for Git)
BRAND_FILES = {
    "67e0e4_e0fae51f4b71433890a3843face16d0c~mv2.png": "logo-e.png",
    "67e0e4_ddb92637dd1e467cb5c64b474a0d2ea7~mv2.png": "wordmark-outline.png",
    "67e0e4_d37a091a8b45426d8099c0a80fe10d88~mv2.jpg": "og-eisenbricht.jpg",
}
for src_name, dst_name in BRAND_FILES.items():
    src = MEDIA / "images" / src_name
    if src.exists():
        shutil.copy2(src, BRAND_DIR / dst_name)
if (BRAND_DIR / "logo-e.png").exists():
    shutil.copy2(BRAND_DIR / "logo-e.png", ROOT / "public" / "favicon.png")

SKIP_IMAGES = {
    "01c3aff52f2a4dffa526d7a9843d46ea.png",
    "0fdef751204647a3bbd7eaa2827ed4f9.png",
    "f9a47e_e7631916c7e4468091c47929b7acdf8a~mv2.png",
}

IMG_RE = re.compile(
    r"https?://static\.wixstatic\.com/media/([A-Za-z0-9_~.-]+\.(?:jpg|jpeg|png|webp|gif|svg))",
    re.I,
)
VID_RE = re.compile(
    r"https?://video\.wixstatic\.com/video/([A-Za-z0-9_]+)/1080p/mp4/file\.mp4",
    re.I,
)

# Known Vimeo IDs recovered for posts where Wix SSR only rendered the Vimeo poster button
KNOWN_VIMEO_BY_SLUG = {
    "0n-wa1t1ng-4-the-l8-sebastian-lendenmann": "879100642",
    "reading-is-a-wrap-joëlle-bischof-linda-christa-bill": "615954338",
}

# Load categories & excerpts from blog-feed.xml
feed_meta = {}
feed_path = RAW / "sitemaps" / "blog-feed.xml"
if feed_path.exists():
    tree = ET.parse(feed_path)
    for item in tree.findall(".//item"):
        link = item.findtext("link", "")
        slug = unquote(link.split("/post/")[-1])
        cats = [c.text.strip() for c in item.findall("category") if c.text and c.text.strip()]
        desc = (item.findtext("description") or "").strip()
        feed_meta[slug] = {"categories": cats, "excerpt": desc}

# Fallback categories for the 6 posts beyond the 20-item RSS window
EXTRA_CATS = {
    "layers-warstwy_de": ["Waiting"],
    "bitte-ned-wägloufe-jetzt": ["Archive"],
    "givememyownname": ["Archive"],
    "play-me-on-standby-doku": ["Archive"],
    "der-rote-hall-deiner-peripherie": ["Archive"],
    "am-i-a-i": ["Archive"],
}


def rewrite_internal_url(href: str) -> str:
    if not href:
        return ""
    href = html.unescape(href).strip()
    if "de.wix.com/templateslp/links" in href:
        return "https://www.eisenbricht.com"
    if href.startswith("https://www.eisenbricht.com"):
        path = href[len("https://www.eisenbricht.com"):] or "/"
        return path
    if href.startswith("http://www.eisenbricht.com"):
        path = href[len("http://www.eisenbricht.com"):] or "/"
        return path
    return href


class RichBlockExtractor(HTMLParser):
    """
    Parse Wix <article> or <main> HTML into an ordered list of structured content blocks:
    - {"type": "heading", "level": 2|3, "html": "..."}
    - {"type": "paragraph", "html": "..."}
    - {"type": "blockquote", "html": "..."}
    - {"type": "image", "src": "/local-media/images/...", "filename": "...", "alt": "..."}
    - {"type": "video", "src": "/local-media/video/...", "filename": "..."}
    - {"type": "embed", "provider": "vimeo"|"youtube"|"soundcloud"|"iframe", "url": "...", "poster": "..."}
    """

    def __init__(self, slug: str, is_post: bool = True):
        super().__init__()
        self.slug = slug
        self.is_post = is_post
        self.blocks = []
        self.skip_depth = 0
        self.in_footer_depth = 0
        self.cur_type = None
        self.cur_level = 2
        self.cur_parts = []
        self.link_stack = []
        self.in_strong = False
        self.in_em = False
        self.seen_images = set()
        self.seen_videos = set()
        self.vimeo_placeholder_emitted = False

    def flush(self):
        if not self.cur_type:
            return
        raw = "".join(self.cur_parts).strip()
        raw = re.sub(r"\s+\n", "\n", raw)
        # Merge adjacent identical links: <a href="X">foo</a><a href="X">bar</a> -> <a href="X">foobar</a>
        raw = re.sub(r'</a>(\s*)<a href="([^"]+)"([^>]*)>', lambda m: m.group(1) if False else m.group(0), raw)
        # Iteratively merge adjacent identical <a> tags
        prev = None
        while prev != raw:
            prev = raw
            raw = re.sub(
                r'<a href="([^"]+)"([^>]*)>([^<]*)</a><a href="\1"[^>]*>',
                r'<a href="\1"\2>\3',
                raw,
            )
        # Remove empty links or empty tags
        raw = re.sub(r'<a href="[^"]*"[^>]*>\s*</a>', "", raw)
        plain = re.sub(r"<[^>]+>", "", raw).strip()
        # Skip Wix post header/meta boilerplate inside <article>
        if self.is_post and plain:
            if re.match(r"^\d+\.\s*(?:Jan|Feb|März|Apr|Mai|Juni|Juli|Aug|Sept|Okt|Nov|Dez)\.?\s*\d{4}$", plain):
                self.cur_type = None
                self.cur_parts = []
                return
            if re.match(r"^\d+\s+Min\.\s+Lesezeit$", plain):
                self.cur_type = None
                self.cur_parts = []
                return
            if plain.startswith("Aktualisiert:") and len(plain) < 40:
                self.cur_type = None
                self.cur_parts = []
                return
        if plain:
            if self.cur_type == "heading":
                self.blocks.append({"type": "heading", "level": self.cur_level, "html": raw, "text": plain})
            elif self.cur_type == "blockquote":
                self.blocks.append({"type": "blockquote", "html": raw, "text": plain})
            else:
                self.blocks.append({"type": "paragraph", "html": raw, "text": plain})
        self.cur_type = None
        self.cur_parts = []

    def handle_starttag(self, tag, attrs):
        ad = dict(attrs)
        hook = ad.get("data-hook", "")

        # Skip Wix blog footer, share buttons, stats, nav, scripts, svgs
        if hook in ("post-footer", "post-main-actions-desktop", "post-stats", "post-title", "time-ago", "time-to-read", "recent-posts", "blog-header"):
            self.skip_depth += 1
            return
        if tag in ("script", "style", "noscript", "svg", "nav", "header", "footer"):
            self.skip_depth += 1
            return
        if self.skip_depth:
            self.skip_depth += 1
            return

        # Wix Vimeo placeholder button inside figure-VIDEO
        if tag == "button":
            style = ad.get("style", "")
            vm = re.search(r"https://i\.vimeocdn\.com/[^\s\"')]+", style)
            if vm:
                self.flush()
                poster = vm.group(0)
                vid_id = KNOWN_VIMEO_BY_SLUG.get(self.slug)
                if vid_id:
                    self.blocks.append({
                        "type": "embed",
                        "provider": "vimeo",
                        "url": f"https://player.vimeo.com/video/{vid_id}",
                        "vimeoId": vid_id,
                        "poster": poster,
                    })
                else:
                    self.blocks.append({
                        "type": "embed",
                        "provider": "vimeo-pending",
                        "url": "",
                        "poster": poster,
                    })
                self.vimeo_placeholder_emitted = True
            self.skip_depth += 1
            return

        # Detect figure-VIDEO for posts like 0n-wa1t1ng-4-the-l8 where SSR didn't render a button
        if hook == "figure-VIDEO" and self.slug in KNOWN_VIMEO_BY_SLUG and not self.vimeo_placeholder_emitted:
            self.flush()
            vid_id = KNOWN_VIMEO_BY_SLUG[self.slug]
            self.blocks.append({
                "type": "embed",
                "provider": "vimeo",
                "url": f"https://player.vimeo.com/video/{vid_id}",
                "vimeoId": vid_id,
            })
            self.vimeo_placeholder_emitted = True

        if tag == "video":
            src = ad.get("src", "")
            m = VID_RE.search(src)
            if m:
                self.flush()
                fname = f"{m.group(1)}-1080p-mp4-file.mp4"
                if fname not in self.seen_videos:
                    self.seen_videos.add(fname)
                    self.blocks.append({
                        "type": "video",
                        "filename": fname,
                        "src": f"/local-media/video/{fname}",
                    })
            return

        if tag == "iframe":
            src = html.unescape(ad.get("src", "")).strip()
            if src:
                self.flush()
                provider = "iframe"
                if "soundcloud.com" in src:
                    provider = "soundcloud"
                elif "vimeo.com" in src:
                    provider = "vimeo"
                elif "youtube.com" in src or "youtu.be" in src:
                    provider = "youtube"
                elif "bandcamp.com" in src:
                    provider = "bandcamp"
                self.blocks.append({"type": "embed", "provider": provider, "url": src})
            return

        if tag == "img":
            src = ad.get("src", "")
            alt = html.unescape(ad.get("alt", "")).strip()
            m = IMG_RE.search(src)
            if m:
                fname = m.group(1)
                if fname not in SKIP_IMAGES and fname not in self.seen_images:
                    self.flush()
                    self.seen_images.add(fname)
                    self.blocks.append({
                        "type": "image",
                        "filename": fname,
                        "src": f"/local-media/images/{fname}",
                        "alt": alt,
                    })
            return

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.flush()
            self.cur_type = "heading"
            self.cur_level = min(max(int(tag[1]), 2), 4)
        elif tag == "blockquote":
            self.flush()
            self.cur_type = "blockquote"
        elif tag in ("p", "li"):
            self.flush()
            self.cur_type = "paragraph"
        elif tag == "br":
            if self.cur_type:
                self.cur_parts.append("<br>")
        elif tag == "a":
            href = rewrite_internal_url(ad.get("href", ""))
            self.link_stack.append(href)
            if href and not href.startswith("#"):
                if not self.cur_type:
                    self.cur_type = "paragraph"
                ext = ' target="_blank" rel="noopener noreferrer"' if href.startswith("http") else ""
                self.cur_parts.append(f'<a href="{html.escape(href, quote=True)}"{ext}>')
        elif tag in ("strong", "b"):
            if not self.cur_type:
                self.cur_type = "paragraph"
            self.cur_parts.append("<strong>")
        elif tag in ("em", "i"):
            if not self.cur_type:
                self.cur_type = "paragraph"
            self.cur_parts.append("<em>")

    def handle_endtag(self, tag):
        if self.skip_depth:
            self.skip_depth -= 1
            return
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote"):
            self.flush()
        elif tag == "a":
            href = self.link_stack.pop() if self.link_stack else ""
            if href and not href.startswith("#") and self.cur_type:
                self.cur_parts.append("</a>")
        elif tag in ("strong", "b") and self.cur_type:
            self.cur_parts.append("</strong>")
        elif tag in ("em", "i") and self.cur_type:
            self.cur_parts.append("</em>")

    def handle_data(self, data):
        if self.skip_depth:
            return
        text = data.replace("\u200b", "").replace("\xa0", " ")
        if not text.strip():
            if self.cur_type and self.cur_parts and not self.cur_parts[-1].endswith(" "):
                self.cur_parts.append(" ")
            return
        if not self.cur_type:
            self.cur_type = "paragraph"
        self.cur_parts.append(html.escape(text))


def extract_blocks(fragment: str, slug: str, is_post: bool = True):
    parser = RichBlockExtractor(slug=slug, is_post=is_post)
    parser.feed(fragment)
    parser.flush()
    return parser.blocks


# 1. Build ALL 26 posts
posts = []
for p in sorted((RAW / "posts").glob("*.html")):
    slug = p.stem
    raw = p.read_text(encoding="utf-8", errors="ignore")
    ld = {}
    for m in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', raw, re.S):
        try:
            obj = json.loads(m)
            if isinstance(obj, dict) and obj.get("@type") == "BlogPosting":
                ld = obj
                break
        except Exception:
            pass

    title_m = re.search(r"<title[^>]*>(.*?)</title>", raw, re.S | re.I)
    title = (ld.get("headline") or (html.unescape(title_m.group(1)).strip() if title_m else slug)).strip()
    author = ld.get("author", {}).get("name", "Eisenbricht") if isinstance(ld.get("author"), dict) else "Eisenbricht"
    date_pub = ld.get("datePublished", "")
    date_mod = ld.get("dateModified", "")

    # Extract reading time from rendered HTML if present
    rt_m = re.search(r"(\d+)\s+Min\.\s+Lesezeit", raw)
    reading_time = int(rt_m.group(1)) if rt_m else 2

    # Cover image
    cover_file = ""
    if isinstance(ld.get("image"), dict) and ld["image"].get("url"):
        cm = IMG_RE.search(ld["image"]["url"])
        if cm and cm.group(1) not in SKIP_IMAGES:
            cover_file = cm.group(1)

    art_m = re.search(r"<article[^>]*>(.*?)</article>", raw, re.S | re.I)
    art_html = art_m.group(1) if art_m else ""
    blocks = extract_blocks(art_html, slug=slug, is_post=True)

    # Remove duplicate first heading if identical to post title
    if blocks and blocks[0]["type"] == "heading" and blocks[0]["text"].strip().lower() == title.lower():
        blocks = blocks[1:]

    # Fallback cover image from first image block if ld+json had none
    if not cover_file:
        for b in blocks:
            if b["type"] == "image":
                cover_file = b["filename"]
                break

    # Categories & excerpt
    fm = feed_meta.get(slug, {})
    cats = fm.get("categories") or EXTRA_CATS.get(slug) or ["Archive"]
    excerpt = fm.get("excerpt") or (ld.get("description") or "").strip()
    if not excerpt:
        for b in blocks:
            if b["type"] == "paragraph" and len(b["text"]) > 40:
                excerpt = b["text"][:210].rstrip() + ("…" if len(b["text"]) > 210 else "")
                break

    posts.append({
        "slug": slug,
        "title": title,
        "author": author,
        "publishedAt": date_pub,
        "updatedAt": date_mod,
        "readingTime": reading_time,
        "categories": cats,
        "excerpt": excerpt,
        "coverImage": f"/local-media/images/{cover_file}" if cover_file else "",
        "coverFilename": cover_file,
        "blocks": blocks,
    })

# Sort posts newest first (keeping exact Wix order for same-day Archive posts)
posts.sort(key=lambda x: x["publishedAt"] or "", reverse=True)

# 2. Build ALL 7 event / exhibition pages (preserving exact metadata & order from /events)
EVENTS_META = [
    {
        "slug": "displays-of-affection2",
        "title": "DISPLAYS OF AFFECTION II",
        "subtitle": "Performance & Text",
        "dateLabel": "02. September 2022",
        "dateSort": "2022-09-02",
        "location": "Material Zürich",
        "locationUrl": "https://materialismus.ch",
    },
    {
        "slug": "kunstundkreide",
        "title": "KUNST & KREIDE",
        "subtitle": "Schweizer Kulturförderung im Gespräch",
        "dateLabel": "25. August 2022",
        "dateSort": "2022-08-25",
        "location": "Kafi Ö Zürich",
        "locationUrl": "https://kafioe.ch",
    },
    {
        "slug": "displays-of-affection",
        "title": "DISPLAYS OF AFFECTION I",
        "subtitle": "Zeichen der Zuneigung",
        "dateLabel": "01. – 03. April 2022",
        "dateSort": "2022-04-01",
        "location": "attheoff.space Werkerei Zürich",
        "locationUrl": "https://attheoff.space",
    },
    {
        "slug": "einzel-nach-weise",
        "title": "EINZEL NACH WEISE",
        "subtitle": "Ausstellung & Audioguide",
        "dateLabel": "28. & 29. August 2021",
        "dateSort": "2021-08-28",
        "location": "SOSO Space Bern",
        "locationUrl": "https://www.sososo.space/",
    },
    {
        "slug": "before-your-very-own-eyes",
        "title": "BEFORE YOUR VERY OWN EYES",
        "subtitle": "„Augenlider sind die wichtigsten Körperteile“",
        "dateLabel": "23. August 2021",
        "dateSort": "2021-08-23",
        "location": "Lehrerzimmer (PROGR) Bern",
        "locationUrl": "",
    },
    {
        "slug": "play-me-on-standby",
        "title": "PLAY ME ON STANDBY",
        "subtitle": "Eile mit Weile",
        "dateLabel": "07. August 2021",
        "dateSort": "2021-08-07",
        "location": "La Voirie Biel/Bienne",
        "locationUrl": "",
    },
    {
        "slug": "ist-das-hier-vorort",
        "title": "IST DAS HIER VORORT?",
        "subtitle": "Last Words from the Periphery",
        "dateLabel": "08. – 22. Mai 2021",
        "dateSort": "2021-05-08",
        "location": "attheoff.space Werkerei Zürich",
        "locationUrl": "https://attheoff.space",
    },
]

events = []
for em in EVENTS_META:
    raw = (RAW / "pages" / f"{em['slug']}.html").read_text(encoding="utf-8", errors="ignore")
    main_m = re.search(r"<main[^>]*>(.*?)</main>", raw, re.S | re.I)
    blocks = extract_blocks(main_m.group(1) if main_m else "", slug=em["slug"], is_post=False)
    poster_file = ""
    filtered_blocks = []
    for b in blocks:
        if b["type"] == "image" and not poster_file:
            poster_file = b["filename"]
            continue  # Hero poster rendered separately
        # Skip duplicate top title/subtitle headings
        if b["type"] == "heading" and b["text"].strip().upper() in (em["title"].upper(), em["subtitle"].upper()):
            continue
        filtered_blocks.append(b)
    events.append({
        **em,
        "status": "past",
        "posterImage": f"/local-media/images/{poster_file}" if poster_file else "",
        "posterFilename": poster_file,
        "blocks": filtered_blocks,
    })

# 3. Build About & Impressum pages
def extract_simple_page(slug: str, title: str):
    raw = (RAW / "pages" / f"{slug}.html").read_text(encoding="utf-8", errors="ignore")
    main_m = re.search(r"<main[^>]*>(.*?)</main>", raw, re.S | re.I)
    blocks = extract_blocks(main_m.group(1) if main_m else "", slug=slug, is_post=False)
    if blocks and blocks[0]["type"] == "heading" and blocks[0]["text"].strip().lower() == title.lower():
        blocks = blocks[1:]
    return {"slug": slug, "title": title, "blocks": blocks}

about_page = extract_simple_page("about", "ABOUT")
impressum_page = extract_simple_page("impressum", "IMPRESSUM")

# 4. Build Audio Pages from media_index.json in exact listening order
media_idx = json.loads((RAW / "media_index.json").read_text(encoding="utf-8"))
qr_order = ["Welcome"] + [str(n) for n in range(101, 114)] + ["Goodbye"]
qr_tracks_raw = {
    a["trackName"]: a
    for a in media_idx["audio"]
    if "page:qr-audioguide-einzel-nach-weise" in a["sources"]
}
qr_tracks = []
for name in qr_order:
    if name in qr_tracks_raw:
        a = qr_tracks_raw[name]
        qr_tracks.append({
            "label": name,
            "filename": a["filename"],
            "src": f"/local-media/audio/{a['filename']}",
        })

fdw_tracks = [
    {
        "label": a["trackName"],
        "filename": a["filename"],
        "src": f"/local-media/audio/{a['filename']}",
    }
    for a in media_idx["audio"]
    if "page:fuck-death-wait-audio" in a["sources"]
]

audio_pages = {
    "qr-audioguide-einzel-nach-weise": {
        "slug": "qr-audioguide-einzel-nach-weise",
        "title": "Einzel nach Weise – Audioguide",
        "subtitle": "QR-Audioguide zur Ausstellung im SOSO Space Bern (28. & 29. August 2021)",
        "relatedEventSlug": "einzel-nach-weise",
        "relatedPostSlug": "enw-audioguide-jennifermerlynscherler",
        "tracks": qr_tracks,
    },
    "fuck-death-wait-audio": {
        "slug": "fuck-death-wait-audio",
        "title": "‘ f u c k   d e a t h - w a i t ‘",
        "subtitle": "Audio File — Maria Arzt",
        "relatedPostSlug": "fuck-death-wait-maria-arzt",
        "tracks": fdw_tracks,
    },
}

site_data = {
    "site": {
        "name": "Eisenbricht",
        "tagline": "Transdisciplinary E-Magazine for Art & Science | Artist-Run | Collaboration",
        "footerTagline": "Art | Artist-run | Kunst",
        "email": "contact.eisenbricht@gmail.com",
        "instagram": "https://www.instagram.com/eisen_bricht/",
        "facebook": "https://www.facebook.com/eisenbrichtartistrun/",
        "featuredPostSlugs": [
            "0n-wa1t1ng-4-the-l8-sebastian-lendenmann",
            "time-crawls-as-i-wait-crttr-x-eisenbricht",
            "layers-warstwy",
        ],
    },
    "posts": posts,
    "events": events,
    "audioPages": audio_pages,
    "pages": {
        "about": about_page,
        "impressum": impressum_page,
    },
}

out_path = DATA_DIR / "site-data.json"
out_path.write_text(json.dumps(site_data, indent=2, ensure_ascii=False), encoding="utf-8")

# Report stats
vid_blocks = sum(1 for pt in posts for b in pt["blocks"] if b["type"] == "video")
emb_blocks = sum(1 for pt in posts for b in pt["blocks"] if b["type"] == "embed")
pend_vimeo = [pt["slug"] for pt in posts for b in pt["blocks"] if b.get("provider") == "vimeo-pending"]
print(f"Built {out_path}")
print(f"  Posts: {len(posts)} (Waiting={sum('Waiting' in p['categories'] for p in posts)}, Archive={sum('Archive' in p['categories'] for p in posts)})")
print(f"  Events: {len(events)}")
print(f"  QR Audioguide tracks: {len(qr_tracks)}, FDW tracks: {len(fdw_tracks)}")
print(f"  Inline video blocks: {vid_blocks}, embed blocks: {emb_blocks}")
print(f"  Pending Vimeo IDs ({len(pend_vimeo)}): {pend_vimeo}")
