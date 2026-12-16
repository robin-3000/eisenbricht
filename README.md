# Eisenbricht (2021–2024)

Digitales Archiv von `eisenbricht.com` (migriert von Wix) mit **Astro + Sanity CMS + Vercel**.

## Stack & Struktur
- **Frontend:** Astro 5 (`output: "static"`), Helvetica Neue / Helvetica, Eisenbricht-Grün (`#03FF00`)
- **CMS & Medien-CDN:** Sanity Projekt **`k6bx25q4`** (Dataset `production`) – alle Bilder, 16 MP3s & 15 MP4-Videos liegen auf `cdn.sanity.io`
- **Erhaltene Original-URLs:** Alle 26 `/post/<slug>`-Artikel, alle 7 Event-Seiten, `/berichte`, `/events`, `/about`, `/impressum`, `/qr-audioguide-einzel-nach-weise`, `/fuck-death-wait-audio`, `/blog-feed.xml` sowie Legacy-Kategorie-URLs

## Lokal entwickeln

```bash
npm install
npm run dev
```

## Auf Vercel deployen & Porkbun DNS umstellen

1. Repo auf GitHub pushen (`wix-export/` und `.env` sind über `.gitignore` ausgeschlossen).
2. In **Vercel** importieren (Framework: **Astro**).
3. Environment Variables in Vercel setzen:
   - `PUBLIC_SANITY_PROJECT_ID=k6bx25q4`
   - `PUBLIC_SANITY_DATASET=production`
4. In Vercel unter **Settings → Domains** `www.eisenbricht.com` und `eisenbricht.com` hinzufügen und die DNS-Einträge bei **Porkbun** setzen.
5. In **Porkbun → Email Forwarding** `contact@eisenbricht.com` an deine private Adresse weiterleiten.

## Hinweis zu 5 Vimeo-Videos
In Sanity (`k6bx25q4`) können bei Bedarf noch die Vimeo-IDs für diese 5 älteren Beiträge ergänzt werden:
- `waiting-game-renea-begolli`
- `kiefer-anna-möll`
- `before-your-very-own-eyes`
- `play-me-on-standby-doku`
- `am-i-a-i`
