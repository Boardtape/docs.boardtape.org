// Checks that each page's Diataxis type matches its folder, and the few quadrant
// rules a machine can see. The rest is the author's job: CLAUDE.md, "Diataxis".
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = "src/content/docs";
const folders = { tutorials: "tutorial", "how-to": "how-to", reference: "reference", explanation: "explanation" };
const problems = [];
let pages = 0;

for (const file of readdirSync(root, { recursive: true }).sort()) {
  if (!/\.mdx?$/.test(file)) continue;
  pages++;
  const fail = (message) => problems.push(`${join(root, file)}: ${message}`);
  const [, frontmatter = "", body = ""] =
    readFileSync(join(root, file), "utf8").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const type = frontmatter.match(/^diataxis:\s*(\S+)/m)?.[1];
  const wip = /^status:\s*wip\s*$/m.test(frontmatter);
  const prose = body.replace(/^\s*```[\s\S]*?^\s*```/gm, "").replace(/`[^`\n]*`/g, "");
  const [audience, folder, ...rest] = file.split("/");

  if (/^index\.mdx?$/.test(file.split("/").at(-1))) {
    if (type !== "landing") fail(`an index page is "landing", not "${type}"`);
    continue;
  }
  if (!["users", "developers"].includes(audience) || !folders[folder]) {
    fail("a page belongs in {users,developers}/{tutorials,how-to,reference,explanation}/");
    continue;
  }
  if (rest.length !== 1) fail("quadrant folders have no subfolders");
  if (type !== folders[folder]) fail(`diataxis is "${type}", but the folder says "${folders[folder]}"`);
  if (wip !== /<WorkInProgress\b/.test(prose)) fail('"status: wip" and <WorkInProgress> go together');
  if (wip) continue;
  if (type === "tutorial" && /^\|.*\|\s*$/m.test(prose)) fail("a tutorial has no tables; link to the reference");
  if (type === "tutorial" && /<Tabs\b/.test(prose)) fail("a tutorial has one path, so no tabs");
  if (type === "explanation" && /<Steps\b/.test(prose)) fail("an explanation has no steps; link to a how-to guide");
  if (type === "reference" && /<Steps\b/.test(prose)) fail("reference has no steps; link to a how-to guide");
}

// astro.config.ts builds the how-to groups in the rail from these landing pages, so
// a guide that is in none of their `##` sections would be missing from the rail.
for (const audience of ["users", "developers"]) {
  const howTo = join(root, audience, "how-to");
  const grouped = readFileSync(join(howTo, "index.mdx"), "utf8").split(/^## /m).slice(1).join("");
  const listed = Array.from(grouped.matchAll(/^- \[.+?\]\(\/(.+?)\/\)/gm), ([, slug]) => slug);
  for (const file of readdirSync(howTo).sort()) {
    const name = file.match(/^(.+)\.mdx?$/)?.[1];
    if (!name || name === "index") continue;
    const count = listed.filter((slug) => slug === `${audience}/how-to/${name}`).length;
    if (count !== 1) problems.push(`${join(howTo, file)}: list it once under a "##" heading in index.mdx, not ${count} times`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Diataxis check passed: ${pages} pages.`);
