import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { URL as NodeURL } from "node:url";

import { expect, it } from "vitest";

it("propagates changed avatar metadata and rejects divergent contracts", () => {
  const cwd = mkdtempSync(join(tmpdir(), "bod-avatar-"));
  try {
    mkdirSync(join(cwd, "apps/api/schema"), { recursive: true });
    mkdirSync(join(cwd, "src"));
    copyFileSync(
      new NodeURL("../../../packages/api-client/media-formats.mjs", import.meta.url),
      join(cwd, "generate.mjs"),
    );
    const avatar = (limit: number) => ({
      put: {
        requestBody: { content: { "image/example": { schema: { "x-maxSizeBytes": limit } } } },
      },
    });
    const generate = (otherLimit: number) => {
      const paths = {
        "/api/v1/media/uploads": {
          post: {
            requestBody: {
              content: {
                "text/plain": {
                  schema: {
                    "x-extensions": ["txt"],
                    "x-preview": "text",
                    "x-source": false,
                    "x-maxSizeBytes": 100,
                  },
                },
              },
            },
          },
        },
        "/api/v1/users/me/avatar": avatar(4567),
        "/api/v1/users/{user_id}/avatar": avatar(otherLimit),
      };
      writeFileSync(join(cwd, "apps/api/schema/openapi.json"), JSON.stringify({ paths }));
      execFileSync(process.execPath, ["generate.mjs"], { cwd, stdio: "pipe" });
    };
    generate(4567);
    const output = readFileSync(join(cwd, "src/media-formats.gen.ts"), "utf8");
    expect(output).toContain('"image/example"');
    expect(output).toContain('"limit": 4567');
    expect(() => generate(7890)).toThrow(/Avatar upload contracts differ/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
