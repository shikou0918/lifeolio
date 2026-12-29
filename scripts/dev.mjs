import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { watch } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = "4174";
const workspace = await mkdtemp(join(tmpdir(), "lifeolio-dev-"));
const database = join(workspace, "learning.sqlite");
const compiler = join(root, "node_modules/typescript/bin/tsc");
const cssFiles = ["learning/style.css", "mock/style.css"];
const watchers = [];
let app, compilerProcess, activeBuild, previous;
let revision;
let styles = 0;
let pending, building, stopping = false;

// Appended only to the development copy of app.js.
function liveReload(revision, styles) {
  let checking = false;
  setInterval(async () => {
    if (checking) return;
    checking = true;
    try {
      const response = await fetch("/manifest.webmanifest", { cache: "no-store" });
      if (!response.ok) return;
      const update = (await response.json()).lifeolioDev;
      if (!update) return;
      if (update.revision !== revision) {
        location.reload();
      } else if (update.styles !== styles) {
        const links = [...document.querySelectorAll('link[rel="stylesheet"]')];
        await Promise.all(links.map((link) => new Promise((resolve, reject) => {
          const replacement = link.cloneNode();
          replacement.href = new URL(link.href).pathname + "?dev=" + update.styles;
          replacement.onload = () => { link.remove(); resolve(); };
          replacement.onerror = () => { replacement.remove(); reject(); };
          link.after(replacement);
        })));
        styles = update.styles;
      }
    } catch {
      // The development server may be restarting. Retry on the next tick.
    } finally {
      checking = false;
    }
  }, 500);
}

async function snapshot() {
  const files = (await readdir(root)).filter((name) => name.endsWith(".ts"));
  for (const name of await readdir(join(root, "learning"))) {
    if (/\.(ts|js|html|css|svg|webmanifest)$/.test(name)) files.push("learning/" + name);
  }
  files.push("tsconfig.json", "mock/style.css");
  return new Map(await Promise.all(files.map(async (file) =>
    [file, await readFile(join(root, file), "utf8")])));
}

async function write(directory, file, content) {
  const target = join(directory, file);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target + ".tmp", content);
  await rename(target + ".tmp", target);
}

async function manifest(directory, contents, version, styleVersion) {
  const data = JSON.parse(contents.get("learning/manifest.webmanifest"));
  data.lifeolioDev = { revision: version, styles: styleVersion };
  await write(directory, "learning/manifest.webmanifest", JSON.stringify(data));
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const closed = once(child, "exit");
  child.kill();
  const force = setTimeout(() => child.kill("SIGKILL"), 2000);
  try { await closed; } finally { clearTimeout(force); }
}

async function rebuild() {
  const contents = await snapshot();
  const changed = [...new Set([...contents.keys(), ...(previous?.keys() ?? [])])]
    .filter((file) => contents.get(file) !== previous?.get(file));
  if (!changed.length) return;
  if (activeBuild && changed.every((file) => cssFiles.includes(file) && contents.has(file))) {
    for (const file of changed) await write(activeBuild, file, contents.get(file));
    await manifest(activeBuild, contents, revision, ++styles);
    previous = contents;
    console.log("Lifeolio dev: CSS updated");
    return;
  }

  const next = await mkdtemp(join(workspace, "build-"));
  try {
    await Promise.all([...contents].map(([file, content]) => write(next, file, content)));
    // Resolve the installed type declarations without copying node_modules.
    compilerProcess = spawn(process.execPath, [compiler, "--outDir", "dist",
      "--typeRoots", join(root, "node_modules/@types")], { cwd: next, stdio: "inherit" });
    const [status] = await once(compilerProcess, "exit");
    compilerProcess = undefined;
    if (stopping) return;
    if (status !== 0) {
      console.error("Lifeolio dev: build failed; watching for changes.");
      return;
    }
    const version = randomUUID();
    await manifest(next, contents, version, styles);
    const entry = "dist/learning/app.js";
    await write(next, entry, await readFile(join(next, entry), "utf8") +
      `\n;(${liveReload.toString()})(${JSON.stringify(version)}, ${styles});\n`);
    const retiring = app;
    app = undefined;
    await stop(retiring);
    if (stopping) return;
    const old = activeBuild;
    // The child gets no inherited .env, database path, or cloud credentials.
    const child = spawn(process.execPath, ["--input-type=module", "-e",
      'process.on("disconnect", () => process.exit()); await import("./dist/server.js");'], {
      cwd: next,
      env: { PORT: port, TEST_DB: database, LIFEOLIO_DEV: "1" },
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    app = child;
    child.once("exit", () => {
      if (!stopping && app === child) {
        console.error("Lifeolio dev: server stopped. Check whether port 4174 is already in use.");
        void shutdown(1);
      }
    });
    activeBuild = next;
    revision = version;
    previous = contents;
    if (old) await rm(old, { recursive: true, force: true });
  } finally {
    if (activeBuild !== next) await rm(next, { recursive: true, force: true });
  }
}

function schedule() {
  clearTimeout(pending);
  pending = setTimeout(async () => {
    if (stopping) return;
    if (building) { schedule(); return; }
    building = rebuild();
    try { await building; } catch (error) { console.error("Lifeolio dev:", error); }
    finally { building = undefined; }
  }, 100);
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  clearTimeout(pending);
  for (const watcher of watchers) watcher.close();
  await Promise.all([stop(app), stop(compilerProcess)]);
  await building?.catch(() => {});
  await rm(workspace, { recursive: true, force: true });
  process.exitCode = code;
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

for (const directory of [root, join(root, "learning"), join(root, "mock")]) {
  watchers.push(watch(directory, (_event, name) => {
    if (!name) { schedule(); return; }
    const file = relative(root, join(directory, name));
    if (cssFiles.includes(file) || file === "tsconfig.json" ||
        (directory === root && basename(file).endsWith(".ts")) ||
        (directory === join(root, "learning") && /\.(ts|js|html|svg|webmanifest)$/.test(file))) {
      schedule();
    }
  }));
}
schedule();
