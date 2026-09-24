import { createHash } from "node:crypto";
import { copyFile, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseExe = path.join(repositoryRoot, "src-tauri", "target", "release", "mdreader.exe");
const rootExe = path.join(repositoryRoot, "mdreader.exe");
const verification = spawnSync(releaseExe, ["--verify-embedded-frontend"], {
  cwd: repositoryRoot,
  encoding: "utf8",
  timeout: 5_000,
  windowsHide: true,
});
if (verification.error || verification.status !== 0) {
  throw new Error(
    "The release executable did not confirm its embedded frontend. " +
      "Rebuild with `npm run build:exe` before copying it. " +
      (verification.error?.message ?? `exit code ${verification.status}`),
  );
}

await copyFile(releaseExe, rootExe);

const [releaseCopy, rootCopy] = await Promise.all([readFile(releaseExe), readFile(rootExe)]);
const sha256 = (contents) => createHash("sha256").update(contents).digest("hex");
const releaseHash = sha256(releaseCopy);
const rootHash = sha256(rootCopy);
if (releaseHash !== rootHash) {
  throw new Error(`Root executable hash mismatch: release=${releaseHash}, root=${rootHash}`);
}

console.log(`Copied runnable release executable to mdreader.exe (SHA-256 ${rootHash}).`);
