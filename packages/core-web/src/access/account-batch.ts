import type { UserCreate } from "@bod/api-client/types.gen";

import { zUserCreate } from "@bod/api-client/zod.gen";

export function parseAccountBatch(text: string, role: string) {
  const users: (UserCreate & { username: string })[] = [];
  const issues: { line: number; kind: "invalid" | "duplicate" }[] = [];
  const usernames = new Set<string>();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const columns = line.split("\t").map((value) => value.trim());
    const [username, firstName, lastName, email, phone] = columns;
    const user = {
      username: username ?? "",
      first_name: firstName || null,
      last_name: lastName || null,
      email: email || null,
      phone: phone || null,
      role_codes: role ? [role] : [],
    };
    if (columns.length > 5 || !zUserCreate.safeParse(user).success) {
      issues.push({ line: index + 1, kind: "invalid" });
    } else if (usernames.has(user.username.toLowerCase())) {
      issues.push({ line: index + 1, kind: "duplicate" });
    } else {
      usernames.add(user.username.toLowerCase());
      users.push(user);
    }
  }
  return { users, issues };
}
