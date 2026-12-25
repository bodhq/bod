import { execFileSync } from "node:child_process";

function sourceRevision() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (sha && /^[\da-f]{40}$/i.test(sha)) return sha;

  try {
    return execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // pri sestaveni ze zdrojoveho archivu nemusi byt k dispozici git
    return "main";
  }
}

const repository = "https://github.com/bodhq/bod";
const revision = sourceRevision();

export const sourceRoot = `${repository}/tree/${revision}`;
export const sourceFile = `${repository}/blob/${revision}`;
