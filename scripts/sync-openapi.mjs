// Regenerates openapi/boardtape.json from the Boardtape source, without touching the
// checkout: it exports one commit to a temporary folder and runs Boardtape's own generator.
//
//   npm run sync:openapi                 # origin/main of ../boardtape
//   npm run sync:openapi -- v0.1.0       # a tag, branch or commit
//   BOARDTAPE_REPO=/path npm run sync:openapi
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cleanSchema } from "./openapi-text.mjs";

const repo = resolve(process.env.BOARDTAPE_REPO ?? "../boardtape");
const ref = process.argv[2] ?? "origin/main";
const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();

if (ref.startsWith("origin/")) git("fetch", "--quiet", "origin");
const commit = git("rev-parse", "--verify", `${ref}^{commit}`);
const work = mkdtempSync(join(tmpdir(), "boardtape-openapi-"));
try {
  git("archive", "--format=tar", `--output=${join(work, "src.tar")}`, commit);
  execFileSync("tar", ["-xf", "src.tar"], { cwd: work });
  // Boardtape pins its uv version; run exactly that one.
  const uv = readFileSync(join(work, "pyproject.toml"), "utf8").match(/required-version\s*=\s*"==([\d.]+)"/)?.[1];
  if (!uv) throw new Error("No pinned uv version in Boardtape's pyproject.toml.");
  const out = join(work, "openapi.json");
  execFileSync("uvx", ["--from", `uv==${uv}`, "uv", "run", "python", "scripts/openapi_schema.py", out], {
    cwd: work,
    stdio: ["ignore", "inherit", "inherit"],
  });
  const schema = cleanSchema(JSON.parse(readFileSync(out, "utf8")));
  // The heading and introduction of the reference's first page; cleanSchema words the rest for readers.
  schema.info.title = "Boardtape HTTP API";
  schema.info.description =
    "Every endpoint of `/api/v1`, generated from Boardtape's source on the `main` branch, which can be ahead of " +
    "the latest release. For authentication, paging, errors and limits, see " +
    "[API conventions](/developers/reference/api-conventions/).";
  writeFileSync("openapi/boardtape.json", `${JSON.stringify(schema, null, 2)}\n`);
  const source = { repository: "https://github.com/Boardtape/boardtape", commit, version: schema.info.version };
  writeFileSync("openapi/source.json", `${JSON.stringify(source, null, 2)}\n`);
  console.log(`openapi/boardtape.json is from ${commit.slice(0, 7)} (${schema.info.version}).`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
