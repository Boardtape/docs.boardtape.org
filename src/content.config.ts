import { defineCollection } from "astro:content";
// `z` re-exported from `astro:content` is deprecated; import it from
// `astro/zod` (the pattern nimbus-docs' own schema helpers document).
import { z } from "astro/zod";
import {
  apiCollection,
  docsCollection,
  partialsCollection,
} from "@cloudflare/nimbus-docs/content";

export const collections = {
  docs: defineCollection(
    docsCollection({
      schemaFields: {
        // The one Diataxis quadrant the page belongs to. "landing" is for index
        // pages, which only route readers. scripts/check-diataxis.mjs checks it
        // against the page's folder.
        diataxis: z.enum(["tutorial", "how-to", "reference", "explanation", "landing"]),
        // "wip" marks a stub for something Boardtape does not ship or support yet.
        status: z.literal("wip").optional(),
        // Nimbus's own flag for a page written for human readers only.
        audience: z.literal("human").optional(),
      },
    }),
  ),
  partials: defineCollection(partialsCollection()),
  // The API reference, generated from the `api` entry in astro.config.ts.
  api: defineCollection(apiCollection()),
};
