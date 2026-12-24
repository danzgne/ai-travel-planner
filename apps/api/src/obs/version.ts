import { execFileSync } from "node:child_process";

/** The deployed commit: Render sets RENDER_GIT_COMMIT; elsewhere it is read from git. */
export function readCommit(env: Readonly<Record<string, string | undefined>>): string {
  const given = env.RENDER_GIT_COMMIT ?? env.GIT_COMMIT;
  if (given) return given;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}
