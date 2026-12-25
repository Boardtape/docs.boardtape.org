// Adds the Content-Security-Policy to dist/_headers after `astro build`.
//
// The pages carry a few small inline scripts (theme and sidebar state, which must
// run before the first paint). Each is allowed by its SHA-256 hash, so the policy
// needs no 'unsafe-inline' for scripts and follows the pages by itself.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dist = "dist";
// Cloudflare drops a _headers line longer than this.
const MAX_LINE = 2000;

const hashes = new Set();
for (const file of readdirSync(dist, { recursive: true })) {
  if (!file.endsWith(".html")) continue;
  const html = readFileSync(join(dist, file), "utf8");
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
    if (/\ssrc\s*=/.test(attrs) || !body) continue;
    // Data blocks (JSON-LD and the like) never run, so CSP does not cover them.
    const type = attrs.match(/\stype\s*=\s*["']?([^"'\s>]+)/)?.[1];
    if (type && !["module", "text/javascript", "importmap", "speculationrules"].includes(type)) continue;
    hashes.add(`'sha256-${createHash("sha256").update(body).digest("base64")}'`);
  }
}

const policy = [
  "default-src 'none'",
  // 'wasm-unsafe-eval' lets Pagefind, the search, run its WebAssembly. It does not allow eval().
  // The beacon is Cloudflare Web Analytics, which Cloudflare adds to each page.
  // It reports to /cdn-cgi/rum on this site, so connect-src needs only 'self'.
  `script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com/beacon.min.js/ ${[...hashes].sort().join(" ")}`,
  // Inline styles: code highlighting and the theme switch set them.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const line = `  Content-Security-Policy: ${policy}`;
if (line.length > MAX_LINE) {
  console.error(`CSP line is ${line.length} characters; Cloudflare allows ${MAX_LINE}. Remove an inline script.`);
  process.exit(1);
}

const path = join(dist, "_headers");
const headers = readFileSync(path, "utf8");
if (/^\s+Content-Security-Policy:/m.test(headers)) {
  console.error(`${path} already has a Content-Security-Policy; run the whole build.`);
  process.exit(1);
}
// One block per path: a second "/*" block could replace the first.
if (!/^\/\*$/m.test(headers)) throw new Error("public/_headers needs a /* block.");
writeFileSync(path, headers.replace(/^\/\*$/m, () => `/*\n${line}`));
console.log(`CSP written to ${path}: ${hashes.size} inline scripts, ${line.length} characters.`);
