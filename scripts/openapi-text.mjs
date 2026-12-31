// Makes the text of Boardtape's OpenAPI schema readable outside its source.
// The descriptions are docstrings: they name requirements and decisions by code,
// such as (AUTH-5), and write code in reStructuredText's double backticks.
// sync-openapi.mjs applies this after it generates the schema.

const CODE = String.raw`(?:(?!UTF|ISO|SHA|RFC)[A-Z]{2,5}-\d+|ADR-\d+)(?: decision \d+)?`;
const JOIN = "(?:, | and |; )";
const inParentheses = new RegExp(String.raw`\s*\(${CODE}(?:${JOIN}${CODE})*\)`, "g");
const endOfParentheses = new RegExp(String.raw`${JOIN}${CODE}(?=\))`, "g");

// Codes that a sentence is built around.
const REWORDED = [
  ["HA-10's own port", "the app's own port"],
  ["it needs no\ncurrent one, and AUTH-2's rule applies", "it needs no\ncurrent one, and at least 12 characters"],
  ["AUTH-2's rule applies", "The new password needs at least 12 characters"],
  ["answer first: see the module docstring", "answer first, in `fewer_chapters`; without it, the request is refused with `409 tracklist.fewer_chapters`"],
  ["the one visible state of PIPE-1", "its one visible state"],
  ["SUB-7's filter on the item title", "A filter on the item title"],
  ["SET-2's order did", "Boardtape's own order did"],
];

const TAGS = {
  audit: "The log of security-relevant actions.",
  auth: "Sign in and out, change or reset a password, end sessions and manage API keys.",
  bookmarklet: "Make the bookmarklet that sends a 1001tracklists page to Boardtape.",
  events: "Live job events, as a stream of server-sent events.",
  ingest: "Preview an address, add its recordings, import files and attach tracklists.",
  jobs: "List jobs, read their logs, and cancel or retry them.",
  libraries: "Create and change libraries, check their files and move them to a new layout.",
  performances: "List, edit, republish, delete and restore performances.",
  plugins: "Configure and test sources, storage and players.",
  settings: "Read the boot-time settings in effect.",
  setup: "Create the first administrator.",
  subscriptions: "Follow a YouTube playlist or channel, and run, pause or resume it.",
  system: "The server's health, and a diagnostics report.",
  tracklists: "Read, edit and activate the tracklists of a performance.",
};

const readable = (text) => {
  let out = text.replace(inParentheses, "").replace(endOfParentheses, "").replaceAll("``", "`");
  for (const [from, to] of REWORDED) out = out.replaceAll(from, to);
  return out;
};

const walk = (value) => {
  if (Array.isArray(value)) value.forEach(walk);
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if ((key === "description" || key === "summary") && typeof item === "string") value[key] = readable(item);
      else walk(item);
    }
  }
};

export function cleanSchema(schema) {
  walk(schema.paths);
  walk(schema.components);
  const used = new Set(
    Object.values(schema.paths).flatMap((path) => Object.values(path).flatMap((operation) => operation.tags ?? [])),
  );
  const missing = [...used].filter((name) => !(name in TAGS));
  if (missing.length > 0) throw new Error(`Describe these tags in scripts/openapi-text.mjs: ${missing.join(", ")}`);
  schema.tags = [...used].sort().map((name) => ({ name, description: TAGS[name] }));
  return schema;
}
