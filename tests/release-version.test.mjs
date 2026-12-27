import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("Pages preparation stamps the page and service worker with the deployed commit", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const workflow = await readFile(join(root, ".github/workflows/pages.yml"), "utf8");
  const script = workflow.match(/- name: Prepare versioned site\n\s+run: \|\n((?: {10}.+\n)+)/)?.[1];
  assert.ok(script, "Pages preparation script not found");
  const directory = await mkdtemp(join(tmpdir(), "hymnly-release-"));
  try {
    for (const name of ["index.html", "styles.css", "config.js", "manifest.webmanifest", "sw.js", "src", "icons", "data"]) {
      await symlink(join(root, name), join(directory, name));
    }
    const sha = "0123456789abcdef0123456789abcdef01234567";
    execFileSync("bash", ["-e", "-c", script], {
      cwd: directory,
      env: { ...process.env, GITHUB_SHA: sha },
    });
    const page = await readFile(join(directory, "site/index.html"), "utf8");
    const worker = await readFile(join(directory, "site/sw.js"), "utf8");
    assert.ok(page.includes('<span id="app-version">0123456789ab</span>'));
    assert.ok(worker.includes(sha));
    assert.ok((await readFile(join(root, "index.html"), "utf8")).includes('<span id="app-version">Development</span>'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
