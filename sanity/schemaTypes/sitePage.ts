import { defineField, defineType } from "sanity";
import { richBodyOf } from "./post";

export const sitePage = defineType({
  name: "sitePage",
  title: "Static Page (About / Impressum)",
  type: "document",
  fields: [
    defineField({ name: "title", title: "Title", type: "string", validation: (r) => r.required() }),
    defineField({ name: "slug", title: "Slug", type: "slug", validation: (r) => r.required() }),
    defineField({ name: "body", title: "Content", type: "array", of: richBodyOf }),
  ],
});
