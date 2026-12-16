import { defineField, defineType } from "sanity";

export const richBodyOf = [
  {
    type: "block",
    styles: [
      { title: "Normal", value: "normal" },
      { title: "Heading 2", value: "h2" },
      { title: "Heading 3", value: "h3" },
      { title: "Quote", value: "blockquote" },
    ],
    marks: {
      decorators: [
        { title: "Strong", value: "strong" },
        { title: "Emphasis", value: "em" },
      ],
      annotations: [
        {
          name: "link",
          type: "object",
          title: "Link",
          fields: [
            { name: "href", type: "string", title: "URL" },
          ],
        },
      ],
    },
  },
  {
    type: "image",
    options: { hotspot: true },
    fields: [
      { name: "alt", type: "string", title: "Alt text / Caption" },
    ],
  },
  {
    name: "videoAsset",
    type: "object",
    title: "Video File (MP4)",
    fields: [
      { name: "file", type: "file", title: "MP4 File", options: { accept: "video/mp4,video/webm" } },
      { name: "caption", type: "string", title: "Caption" },
    ],
  },
  {
    name: "embed",
    type: "object",
    title: "External Embed (Vimeo / YouTube / SoundCloud / Bandcamp)",
    fields: [
      {
        name: "provider",
        type: "string",
        title: "Provider",
        options: { list: ["vimeo", "youtube", "soundcloud", "bandcamp", "iframe"] },
      },
      { name: "url", type: "url", title: "Embed / Player URL" },
      { name: "vimeoId", type: "string", title: "Vimeo ID (optional)" },
    ],
  },
];

export const post = defineType({
  name: "post",
  title: "Bericht (E-Magazine)",
  type: "document",
  fields: [
    defineField({ name: "title", title: "Title", type: "string", validation: (r) => r.required() }),
    defineField({
      name: "slug",
      title: "Slug (URL: /post/<slug>)",
      type: "slug",
      options: { source: "title", maxLength: 120 },
      validation: (r) => r.required(),
    }),
    defineField({ name: "author", title: "Author / Editor", type: "string", initialValue: "Eisenbricht" }),
    defineField({ name: "publishedAt", title: "Published at", type: "datetime" }),
    defineField({ name: "updatedAt", title: "Updated at", type: "datetime" }),
    defineField({ name: "readingTime", title: "Reading time (minutes)", type: "number", initialValue: 3 }),
    defineField({
      name: "categories",
      title: "Categories",
      type: "array",
      of: [{ type: "string" }],
      options: {
        list: [
          { title: "Waiting", value: "Waiting" },
          { title: "Archive", value: "Archive" },
        ],
      },
    }),
    defineField({ name: "featured", title: "Featured on Homepage", type: "boolean", initialValue: false }),
    defineField({ name: "excerpt", title: "Excerpt", type: "text", rows: 3 }),
    defineField({ name: "coverImage", title: "Cover Image", type: "image", options: { hotspot: true } }),
    defineField({ name: "body", title: "Content", type: "array", of: richBodyOf }),
  ],
  orderings: [
    {
      title: "Newest first",
      name: "publishedAtDesc",
      by: [{ field: "publishedAt", direction: "desc" }],
    },
  ],
  preview: {
    select: { title: "title", subtitle: "publishedAt", media: "coverImage" },
  },
});
