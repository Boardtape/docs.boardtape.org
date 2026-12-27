// Compares the facts that these docs repeat with Boardtape's own source.
//
//   npm run check:drift            # the release named in drift.json; fails on a difference
//   npm run check:drift -- main    # Boardtape's main branch; only lists what will change
//
// It downloads that version of Boardtape's source to a temporary folder and reads the facts
// there (scripts/drift-facts.py), with the uv version that Boardtape pins. It needs uv.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const root = "src/content/docs";
const expected = JSON.parse(readFileSync("drift.json", "utf8"));
const target = process.argv[2] ?? "release";
if (!["release", "main"].includes(target)) throw new Error(`Compare with "release" or "main", not "${target}".`);
const onMain = target === "main";
const ref = onMain ? "refs/heads/main" : `refs/tags/v${expected.release}`;
const name = onMain ? "Boardtape's main branch" : `Boardtape ${expected.release}`;

const work = mkdtempSync(join(tmpdir(), "boardtape-drift-"));
const problems = [];
let compared = 0;
const check = (ok, where, message) => {
  compared++;
  if (!ok) problems.push(`${where}: ${message}`);
};

try {
  const source = join(work, "source");
  const facts = await readFacts(source);
  checkVersions();
  checkSettings(facts);
  checkPlugins(facts);
  checkCommands(facts);
  checkCodes(facts);
  checkCompose(facts);
  checkDesignTokens(facts);
  checkSourceLinks(source);
  if (onMain) checkMain(facts);
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (problems.length) {
  const list = problems.map((problem) => `- ${problem}`).join("\n");
  const title = `The docs differ from ${name} in ${problems.length} place${problems.length === 1 ? "" : "s"}`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${title}\n\n${list}\n`);
  console.error(`${title}:\n${list}`);
  if (!onMain) process.exitCode = 1;
} else {
  console.log(`Drift check passed: ${compared} facts match ${name}.`);
}

async function readFacts(source) {
  const url = `https://codeload.github.com/Boardtape/boardtape/tar.gz/${ref}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  writeFileSync(join(work, "source.tar.gz"), Buffer.from(await response.arrayBuffer()));
  mkdirSync(source);
  execFileSync("tar", ["-xzf", join(work, "source.tar.gz"), "--strip-components=1", "-C", source]);
  const uv = readFileSync(join(source, "pyproject.toml"), "utf8").match(/required-version\s*=\s*"==([\d.]+)"/)?.[1];
  if (!uv) throw new Error("No pinned uv version in Boardtape's pyproject.toml.");
  const out = join(work, "facts.json");
  const run = ["uv", "run", "--quiet", "--frozen", "--no-default-groups", "--all-packages", "python"];
  const { VIRTUAL_ENV, ...env } = process.env;
  execFileSync("uvx", ["--quiet", "--from", `uv==${uv}`, ...run, resolve("scripts/drift-facts.py"), out], {
    cwd: source,
    env,
    stdio: "inherit",
  });
  return JSON.parse(readFileSync(out, "utf8"));
}

function pages() {
  return readdirSync(root, { recursive: true })
    .filter((file) => /\.mdx?$/.test(file))
    .sort()
    .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));
}

/** The table rows of a page: the heading above each, and its cells by column name. */
function rows(file) {
  const found = [];
  let heading = "";
  let columns = null;
  for (const line of readFileSync(join(root, file), "utf8").split("\n")) {
    if (line.startsWith("## ")) heading = line.slice(3).trim();
    if (!line.startsWith("|")) {
      columns = null;
      continue;
    }
    const cells = line.replace(/^\||\|\s*$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim());
    if (!columns) columns = cells;
    else if (!/^:?-+:?$/.test(cells[0])) {
      found.push({ heading, ...Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? ""])) });
    }
  }
  return found;
}

function codes(cell) {
  return [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
}

function plain(cell) {
  return cell.replaceAll("`", "");
}

/** Reports what only one side has. */
function compareNames(where, what, inCode, inDocs) {
  for (const item of inCode) check(inDocs.includes(item), where, `${what} \`${item}\` is missing`);
  for (const item of inDocs) {
    if (!inCode.includes(item)) check(false, where, `${what} \`${item}\` does not exist in ${name}`);
  }
}

function compareDefault(where, key, field, cell) {
  const docs = plain(cell);
  const words = expected.defaultsInWords[key];
  if (words) {
    const same = isDeepStrictEqual(field.default, words.code) && docs === words.docs;
    check(same, where, `the default of \`${key}\` is ${JSON.stringify(field.default)}; the page says "${docs}"`);
    return;
  }
  const value = field.default;
  const accepted =
    field.required ? ["none"]
    : value === null ? ["not set", "none"]
    : typeof value === "boolean" ? [String(value), value ? "on" : "off"]
    : typeof value === "object" && Object.keys(value).length === 0 ? [JSON.stringify(value), "none"]
    : typeof value === "object" ? [JSON.stringify(value)]
    : [String(value)];
  check(accepted.includes(docs), where, `the default of \`${key}\` is ${accepted[0]}; the page says "${docs}"`);
}

/** Every version of Boardtape that a page names is the release, or listed in drift.json. */
function checkVersions() {
  if (onMain) return;
  const version = /(?:\bv?|boardtape(?:==|:|\/v))(\d+\.\d+\.\d+(?:a|b|rc)\d+)|boardtape(?:==|:|\/v)(\d+\.\d+\.\d+)/g;
  for (const { file, text } of pages()) {
    for (const [, preRelease, stable] of text.matchAll(version)) {
      const found = preRelease ?? stable;
      const known = found === expected.release || Object.hasOwn(expected.olderReleasesNamed, found);
      check(known, file, `names Boardtape ${found}, but the docs describe ${expected.release}`);
    }
  }
}

function checkSettings({ settings }) {
  const file = "users/reference/configuration.mdx";
  const documented = rows(file).filter((row) => row.Key);
  compareNames(file, "the setting", Object.keys(settings), documented.map((row) => plain(row.Key)));
  for (const row of documented) {
    const key = plain(row.Key);
    if (settings[key]) compareDefault(file, key, settings[key], row.Default);
  }
  const variables = Object.keys(settings).map((key) => `BOARDTAPE__${key.replaceAll(".", "__").toUpperCase()}`);
  for (const { file, text } of pages()) {
    for (const [found] of text.matchAll(/\bBOARDTAPE__[A-Z][A-Z_]*[A-Z]\b/g)) {
      if (/__(FOO|SECTION__KEY)$/.test(found)) continue; // placeholders
      check(variables.includes(found), file, `the variable \`${found}\` does not exist in ${name}`);
    }
  }
}

function checkPlugins({ plugins }) {
  const file = "users/reference/app-settings.mdx";
  const headings = {
    source_youtube: "YouTube source",
    player_music_assistant: "Music Assistant player",
    player_webhook: "Webhook player",
  };
  const all = rows(file);
  for (const [plugin, settings] of Object.entries(plugins)) {
    const documented = all.filter((row) => row.Key && row.heading === headings[plugin]);
    const known = Object.keys(settings).filter((key) => !expected.notDocumented[`${plugin}.${key}`]);
    compareNames(file, `the ${headings[plugin] ?? plugin} setting`, known, documented.map((row) => plain(row.Key)));
    for (const row of documented) {
      const key = plain(row.Key);
      if (!settings[key]) continue;
      const words = Object.hasOwn(expected.defaultsInWords, `${plugin}.${key}`) ? `${plugin}.${key}` : null;
      compareDefault(file, words ?? key, settings[key], row.Default);
      const required = /^Required\./.test(row.Meaning);
      check(required === !!settings[key].required, file, `\`${plugin}.${key}\` is ${settings[key].required ? "" : "not "}required`);
    }
  }
}

function checkCommands({ commands }) {
  const file = "users/reference/command-line.mdx";
  const text = readFileSync(join(root, file), "utf8");
  const documented = Object.fromEntries(
    [...text.matchAll(/^## `boardtape ([a-z-]+)((?: \S+)*)`$/gm)].map(([heading, command, rest]) => [
      command,
      { heading: heading.slice(3), arguments: rest.replace(/[[\]]/g, "").split(" ").filter(Boolean) },
    ]),
  );
  compareNames(file, "the command", Object.keys(commands), Object.keys(documented));
  const options = rows(file).filter((row) => row.Option);
  for (const [command, { arguments: names, options: flags }] of Object.entries(commands)) {
    if (!documented[command]) continue;
    const own = options.filter((row) => row.heading === documented[command].heading);
    compareNames(file, `the \`${command}\` argument`, names, documented[command].arguments);
    compareNames(file, `the \`${command}\` option`, flags, own.flatMap((row) => codes(row.Option)));
  }
}

/** Every code a job can end with is on the page, and every code on the page is in the source. */
function checkCodes({ job_codes, code_literals }) {
  const file = "users/reference/error-codes.mdx";
  const documented = rows(file).flatMap((row) => codes(row.Code ?? ""));
  for (const code of job_codes) check(documented.includes(code), file, `the code \`${code}\` is missing`);
  for (const code of documented) {
    check(code_literals.includes(code), file, `the code \`${code}\` does not exist in ${name}`);
  }
}

function checkCompose({ compose }) {
  const file = "users/reference/compose-variables.mdx";
  const column = "Value in `.env.example`";
  const documented = rows(file).filter((row) => row.Variable);
  compareNames(file, "the variable", Object.keys(compose), documented.flatMap((row) => codes(row.Variable)));
  for (const row of documented) {
    for (const variable of codes(row.Variable)) {
      // The page describes this one, and on main the version is the next one.
      if (variable === "BGUTIL_IMAGE_TAG" || (onMain && variable === "BT_VERSION")) continue;
      if (!Object.hasOwn(compose, variable)) continue;
      const value = compose[variable] || "empty";
      check(plain(row[column]) === value, file, `\`${variable}\` is ${value}; the page says "${plain(row[column])}"`);
    }
  }
}

/** The design tokens, their values in each theme, and the contrast ratios that follow from them. */
function checkDesignTokens({ design_tokens: themes }) {
  const file = "developers/reference/design-system.mdx";
  const all = rows(file);
  const documented = all.filter((row) => row.Token);
  compareNames(file, "the token", Object.keys(themes.standalone), documented.map((row) => plain(row.Token)));
  const columns = {
    Standalone: "standalone",
    Value: "standalone",
    Light: "light",
    Dark: "dark",
    "Inside Home Assistant": "home_assistant",
    "With reduced motion": "reduced_motion",
  };
  // The page leaves out oklch(), the unit of zero and all but the first font of a list.
  const short = (value) =>
    value
      .replace(/^oklch\(([\d./ ]+)\)$/, "$1")
      .replace(/^0px$/, "0")
      .replace(/^"?([\w -]+)"?,[^()]*$/, "$1");
  for (const row of documented) {
    const token = plain(row.Token);
    if (!themes.standalone[token]) continue;
    let before = null;
    for (const [column, theme] of Object.entries(columns)) {
      if (!Object.hasOwn(row, column)) continue;
      const [value, filledIn] = themes[theme][token];
      const docs = plain(row[column]);
      const words = expected.tokensInWords[token]?.[column];
      const same =
        words ? value === words.code && docs === words.docs
        : docs === "the same" ? value === before
        : [short(value), short(filledIn)].includes(docs);
      check(same, file, `\`${token}\` is ${short(value)} (${column}); the page says "${docs}"`);
      before = value;
    }
    const [still, moving] = [themes.reduced_motion[token][0], themes.standalone[token][0]];
    if (still !== moving && !Object.hasOwn(row, "With reduced motion")) {
      check(false, file, `\`${token}\` is ${still} with reduced motion, which the page does not say`);
    }
  }

  let colour = "";
  for (const row of all.filter((row) => Object.hasOwn(row, "Background"))) {
    colour = plain(row.Colour) || colour;
    const background = `--bt-${row.Background.replace(", on hover", "-hover")}`;
    for (const [column, theme] of [["Light", "light"], ["Dark", "dark"]]) {
      const pair = [colour, background].map((token) => themes[theme][token]?.[1]);
      const ratio = pair.every(Boolean) ? contrast(...pair).toFixed(2) : "unknown";
      const where = `the contrast of \`${colour}\` on \`${background}\` (${column})`;
      check(row[column] === ratio, file, `${where} is ${ratio}; the page says ${row[column]}`);
    }
  }
}

/** The WCAG 2 contrast ratio of two opaque oklch() colours. */
function contrast(...colours) {
  const [dark, light] = colours.map(luminance).sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(colour) {
  const [, ...numbers] = colour.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/) ?? [];
  if (!numbers.length) throw new Error(`Cannot read the colour "${colour}".`);
  const [lightness, chroma, hue] = numbers.map(Number);
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const [red, green, blue] = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => Math.min(1, Math.max(0, channel)));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Every link to a file in Boardtape's repository leads to a file, on the version it names. */
function checkSourceLinks(source) {
  const version = onMain ? "main" : `v${expected.release}`;
  const link =
    /(?:github\.com\/Boardtape\/boardtape\/(?:blob|tree)|raw\.githubusercontent\.com\/Boardtape\/boardtape)\/([^/\s]+)\/([^\s)#"'`<>]+)/g;
  for (const { file, text } of pages()) {
    for (const [, linked, path] of text.matchAll(link)) {
      if (linked === version) check(existsSync(join(source, path)), file, `links to ${path}, which is not in ${name}`);
    }
  }
}

function checkMain({ latest_release, openapi }) {
  check(
    latest_release === expected.release,
    "drift.json",
    `Boardtape ${latest_release} is out, but the docs describe ${expected.release}`,
  );
  const { info: _generated, ...api } = openapi;
  const { info: _published, ...ours } = JSON.parse(readFileSync("openapi/boardtape.json", "utf8"));
  check(isDeepStrictEqual(api, ours), "openapi/boardtape.json", "is out of date; run `npm run sync:openapi`");
}
