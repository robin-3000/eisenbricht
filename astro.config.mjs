import { defineConfig } from "astro/config";
import fs from "node:fs";
import path from "node:path";

const MIME_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
};

/**
 * Serves /local-media/* directly from ./wix-export/media during `astro dev` and `astro preview`
 * with full HTTP Range support (for MP3 & MP4 seeking) without copying ~550 MB into public/ or dist/.
 */
function localWixMediaPlugin() {
  const mediaRoot = path.resolve("./wix-export/media");

  const middleware = (req, res, next) => {
    if (!req.url || !req.url.startsWith("/local-media/")) {
      return next();
    }
    const relPath = decodeURIComponent(req.url.slice("/local-media/".length).split("?")[0]);
    const filePath = path.resolve(mediaRoot, relPath);
    if (!filePath.startsWith(mediaRoot) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }

    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const range = req.headers.range;

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=3600");

    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
        res.setHeader("Content-Length", end - start + 1);
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }

    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(filePath).pipe(res);
  };

  return {
    name: "eisenbricht-local-media",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  site: "https://www.eisenbricht.com",
  output: "static",
  trailingSlash: "ignore",
  vite: {
    plugins: [localWixMediaPlugin()],
  },
});
