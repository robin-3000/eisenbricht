import { defineField, defineType } from "sanity";

export const audioPage = defineType({
  name: "audioPage",
  title: "Audio Page / QR-Audioguide",
  type: "document",
  fields: [
    defineField({ name: "title", title: "Title", type: "string", validation: (r) => r.required() }),
    defineField({
      name: "slug",
      title: "Slug (URL: /<slug>)",
      type: "slug",
      validation: (r) => r.required(),
    }),
    defineField({ name: "subtitle", title: "Subtitle / Credits", type: "string" }),
    defineField({ name: "relatedEventSlug", title: "Related Event Slug (optional)", type: "string" }),
    defineField({ name: "relatedPostSlug", title: "Related Post Slug (optional)", type: "string" }),
    defineField({
      name: "tracks",
      title: "Audio Tracks",
      type: "array",
      of: [
        {
          type: "object",
          fields: [
            { name: "label", type: "string", title: "Track Label (e.g. Welcome, 101)" },
            { name: "audioFile", type: "file", title: "Audio File (MP3/WAV)", options: { accept: "audio/*" } },
          ],
          preview: {
            select: { title: "label" },
          },
        },
      ],
    }),
  ],
});
