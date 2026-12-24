// Creates one account per role on the database of DATABASE_URL and writes their passwords to the
// git-ignored ACCESS.md: node --env-file=<file> apps/api/src/cli/marking-accounts.ts <site URL>
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hashPassword } from "../auth/password.ts";
import { createPgStore } from "../store/pg.ts";
import type { Role, Store } from "../store/types.ts";

const ACCOUNTS: readonly { name: string; role: Role; use: string }[] = [
  { name: "Member One", role: "member", use: "plans, groups, manual mode, reports, reviews" },
  { name: "Member Two", role: "member", use: "second member: joins the group, edits together" },
  { name: "Business", role: "business", use: "promotional posts" },
  { name: "Admin", role: "admin", use: "approves posts, reads companion reports and operations" },
  { name: "Observer", role: "observer", use: "read-only dashboard, logs and traces" },
];

export async function createMarkingAccounts(store: Store) {
  const suffix = randomBytes(3).toString("hex");
  const made = [];
  for (const { name, role, use } of ACCOUNTS) {
    const email = `${name.toLowerCase().replace(" ", "-")}-${suffix}@example.com`;
    const password = randomBytes(12).toString("base64url");
    const passwordHash = await hashPassword(password);
    const user = await store.createUser({ email, passwordHash, displayName: name });
    if (!user || !(await store.setRole(email, role))) throw new Error(`could not create ${email}`);
    made.push({ email, password, role, use });
  }
  return made;
}

export const accessFile = (
  url: string,
  accounts: Awaited<ReturnType<typeof createMarkingAccounts>>,
) => `# Access

Site: <${url}>

| Role | Email | Password | For |
| ---- | ----- | -------- | --- |
${accounts.map((a) => `| ${a.role} | ${a.email} | \`${a.password}\` | ${a.use} |`).join("\n")}

Sign in with the observer account (read-only) or the admin account, then:

- Dashboard and SLO: <${url}/ops>
- Logs, by any id: <${url}/ops?tab=logs>
- Traces: <${url}/ops?tab=runs>
- Planning sessions, manual and agent: <${url}/ops?tab=sessions>
- Alert history: <${url}/ops?tab=alerts>
- Deployed commit, no account needed: <${url}/version>
`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = process.argv[2]?.replace(/\/$/, "");
  const databaseUrl = process.env.DATABASE_URL;
  if (!site || !databaseUrl) {
    console.error("Usage: set DATABASE_URL, then: marking-accounts.ts https://site.example");
    process.exit(1);
  }
  const file = fileURLToPath(new URL("../../../../ACCESS.md", import.meta.url));
  await writeFile(file, "", { flag: "wx" });
  await writeFile(
    file,
    accessFile(site, await createMarkingAccounts(await createPgStore(databaseUrl))),
  );
  console.log(`Wrote ${file}. It holds passwords: keep it out of git.`);
  process.exit(0);
}
