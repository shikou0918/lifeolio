import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { initializeMockDatabase } from "./mock-fixtures.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = 4175;
const mockDir = join(root, "data", "mock");
const database = join(mockDir, "learning.sqlite");
const marker = join(mockDir, ".lifeolio-mock");
const markerText = "Lifeolio isolated synthetic mock database v1\n";
const reset = process.argv.includes("--reset");

if (resolve(process.cwd()) !== root) throw new Error("Run the mock command from the Lifeolio repository root.");

async function ensurePortIsFree() {
  const probe = createServer();
  await new Promise((resolveProbe, rejectProbe) => {
    probe.once("error", rejectProbe);
    probe.listen(port, "127.0.0.1", () => probe.close(resolveProbe));
  }).catch(() => {
    throw new Error(`Port ${port} is already in use. The mock will not stop or reuse another service.`);
  });
}

await ensurePortIsFree();
await mkdir(mockDir, { recursive: true });
const realMockDir = await realpath(mockDir);
if (realMockDir !== mockDir || !realMockDir.startsWith(root + sep))
  throw new Error("Mock data path must stay inside this checkout's data/mock directory.");

let markerExists = false;
try {
  const stat = await lstat(marker);
  if (!stat.isFile() || stat.isSymbolicLink() || await readFile(marker, "utf8") !== markerText)
    throw new Error("Mock marker is invalid; refusing to use this directory.");
  markerExists = true;
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const contents = await readdir(mockDir);
if (!markerExists && contents.length)
  throw new Error("data/mock is not an initialized mock directory. No files were changed.");
if (reset && !markerExists)
  throw new Error("Refusing reset without an existing mock marker. Start the mock once before resetting it.");
if (!markerExists) await writeFile(marker, markerText, { flag: "wx" });

let dbExists = false;
try {
  const stat = await lstat(database);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Mock database path is not a regular file.");
  dbExists = true;
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

if (reset) {
  for (const suffix of ["", "-wal", "-shm"]) await rm(database + suffix, { force: true });
  dbExists = false;
}

if (!dbExists) {
  const count = initializeMockDatabase(database);
  console.log(`Created isolated mock database with ${count} synthetic records.`);
} else {
  console.log("Using the existing isolated mock database; its records were left unchanged.");
}

const child = spawn(process.execPath, [join(root, "dist", "server.js")], {
  cwd: root,
  // Do not inherit .env credentials, cloud settings, or an alternate database path.
  env: { PATH: process.env.PATH ?? "", PORT: String(port), TEST_DB: database, LIFEOLIO_MOCK: "1" },
  stdio: "inherit",
});
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  if (stopping) return;
  stopping = true;
  child.kill(signal);
});
child.once("error", error => {
  console.error("Could not start isolated Lifeolio mock:", error.message);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
