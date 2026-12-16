import { defineField, defineType } from "sanity";
import { richBodyOf } from "./post";

export const event = defineType({
  name: "event",
  title: "Event / Ausstellung",
  type: "document",
  fields: [
    defineField({ name: "title", title: "Title", type: "string", validation: (r) => r.required() }),
    defineField({
      name: "slug",
      title: "Slug (URL: /<slug>)",
      type: "slug",
      options: { source: "title", maxLength: 96 },
      validation: (r) => r.required(),
    }),
    defineField({ name: "subtitle", title: "Subtitle", type: "string" }),
    defineField({ name: "dateLabel", title: "Display Date (e.g. 01. – 03. April 2022)", type: "string" }),
    defineField({ name: "dateSort", title: "Sort Date", type: "date" }),
    defineField({ name: "location", title: "Location / Venue", type: "string" }),
    defineField({ name: "locationUrl", title: "Location URL", type: "url" }),
    defineField({
      name: "status",
      title: "Status",
      type: "string",
      initialValue: "past",
      options: {
        list: [
          { title: "Upcoming", value: "upcoming" },
          { title: "Past", value: "past" },
        ],
      },
    }),
    defineField({ name: "posterImage", title: "Poster / Flyer Image", type: "image", options: { hotspot: true } }),
    defineField({ name: "body", title: "Description", type: "array", of: richBodyOf }),
  ],
  orderings: [
    {
      title: "Date descending",
      name: "dateDesc",
      by: [{ field: "dateSort", direction: "desc" }],
    },
  ],
  preview: {
    select: { title: "title", subtitle: "dateLabel", media: "posterImage" },
  },
});
