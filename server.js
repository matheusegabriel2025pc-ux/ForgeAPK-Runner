import express from "express";
import cors from "cors";
import multer from "multer";
import AdmZip from "adm-zip";
import rateLimit from "express-rate-limit";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const app = express();
const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.FORGEAPK_API_KEY;
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 100 * 1024 * 1024 } });

app.use(cors({ origin: process.env.ALLOWED_ORIGIN || "*" }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 8 }));
function authorized(req, res, next) {
  const got = Buffer.from(req.get("x-api-key") || "");
  const want = Buffer.from(API_KEY || "");
  if (!API_KEY || got.length !== want.length || !timingSafeEqual(got, want)) {
    return res.status(401).json({ error: "API key inválida ou não configurada." });
  }
  next();
}
app.get("/health", (_req, res) => res.json({ ok: true, service: "ForgeAPK Runner" }));
app.post("/api/build", authorized, upload.single("project"), async (req, res) => {
  const work = path.join(os.tmpdir(), "forgeapk-" + randomUUID());
  try {
    if (!req.file) return res.status(400).json({ error: "Envie um arquivo ZIP no campo project." });
    const { appName, appId, version } = req.body;
    if (!appName || !version || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(appId || "")) {
      return res.status(400).json({ error: "Nome, versão ou package name inválido." });
    }
    await fs.mkdir(work, { recursive: true });
    const zip = new AdmZip(req.file.path);
    const entries = zip.getEntries();
    for (const entry of entries) {
      const normalized = path.posix.normalize(entry.entryName.replaceAll("\\\\", "/"));
      if (normalized.startsWith("../") || normalized === ".." || path.isAbsolute(normalized)) {
        throw new Error("ZIP contém caminho inseguro.");
      }
    }
    zip.extractAllTo(work, true);
    const candidates = await fs.readdir(work, { withFileTypes: true });
    let root = work;
    if (!candidates.some(x => x.isFile() && x.name.toLowerCase() === "index.html") && candidates.length === 1 && candidates[0].isDirectory()) {
      root = path.join(work, candidates[0].name);
    }
    try { await fs.access(path.join(root, "index.html")); }
    catch { throw new Error("Não encontrei index.html na raiz do ZIP (ou em uma pasta única dentro dele)."); }

    const config = {
      appId, appName,
      webDir: ".",
      bundledWebRuntime: false
    };
    await fs.writeFile(path.join(root, "capacitor.config.json"), JSON.stringify(config, null, 2));
    await exec("npm", ["init", "-y"], { cwd: root, timeout: 30_000 });
    await exec("npm", ["install", "@capacitor/core", "@capacitor/cli", "@capacitor/android"], { cwd: root, timeout: 180_000 });
    await exec("npx", ["cap", "add", "android"], { cwd: root, timeout: 120_000 });
    await exec("npx", ["cap", "sync", "android"], { cwd: root, timeout: 120_000 });
    const androidDir = path.join(root, "android");
    await exec("./gradlew", ["assembleDebug"], { cwd: androidDir, timeout: 900_000 });
    const apk = path.join(androidDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
    await fs.access(apk);
    res.download(apk, `${String(appName).replace(/[^a-z0-9_-]/gi, "_")}-${version}-debug.apk`);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err?.message || "Falha na compilação." });
  } finally {
    if (req.file?.path) await fs.rm(req.file.path, { force: true }).catch(() => {});
    await fs.rm(work, { recursive: true, force: true }).catch(() => {});
  }
});
app.listen(PORT, () => console.log(`ForgeAPK Runner ativo na porta ${PORT}`));
