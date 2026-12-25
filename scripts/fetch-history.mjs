// Fetches the full Git history before a build on Cloudflare.
//
// Workers Builds makes a shallow clone, and Nimbus then leaves out each page's
// "Updated" date. Cloudflare sets WORKERS_CI; everywhere else this does nothing.
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

if (process.env.WORKERS_CI) {
  try {
    if (git("rev-parse", "--is-shallow-repository") === "true") {
      git("fetch", "--unshallow");
      console.log("Fetched the full Git history.");
    }
  } catch (error) {
    // The site is complete without the dates, so do not stop a deployment for them.
    console.warn(`Could not fetch the Git history, so pages get no "Updated" date: ${error.message}`);
  }
}
