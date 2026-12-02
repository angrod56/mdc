#!/usr/bin/env node
// Configura el servidor MCP de APIMart en tu computadora para:
//   - Antigravity (~/.gemini/antigravity/mcp_config.json)
//   - Claude Code a nivel de usuario (funciona en cualquier carpeta, también dentro de Warp)
//   - Warp (genera el JSON listo para pegar)
//
// Uso:  node scripts/instalar-local.mjs
// La key se pide por teclado, o se toma de APIMART_API_KEY si ya está exportada.

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";

const repoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverPath = join(repoDir, "mcp", "apimart", "server.mjs");
const outputDir = process.env.APIMART_OUTPUT_DIR || join(homedir(), "apimart-output");

async function askKey() {
  if (process.env.APIMART_API_KEY) return process.env.APIMART_API_KEY.trim();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const key = (await rl.question("Pega tu API key de APIMart (https://apimart.ai/keys): ")).trim();
  rl.close();
  return key;
}

async function checkKey(key) {
  try {
    const res = await fetch("https://api.apimart.ai/v1/user/balance", { headers: { Authorization: `Bearer ${key}` } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return `la API respondió ${res.status}: ${data?.error?.message || "error"}`;
    const d = data.data || data;
    console.log(`✔ Key válida. Saldo: ${d.remain_balance ?? "?"} $`);
    return null;
  } catch (e) {
    return `no se pudo contactar con APIMart (${e.message})`;
  }
}

function serverConfig(key) {
  return {
    command: process.execPath, // ruta absoluta de node: evita problemas de PATH en apps gráficas
    args: [serverPath],
    env: { APIMART_API_KEY: key, APIMART_OUTPUT_DIR: outputDir },
  };
}

function mergeJsonFile(file, key) {
  mkdirSync(dirname(file), { recursive: true });
  let cfg = {};
  if (existsSync(file)) {
    const raw = readFileSync(file, "utf8").trim();
    if (raw) {
      try {
        cfg = JSON.parse(raw);
      } catch {
        throw new Error(`${file} no es JSON válido; corrígelo o bórralo y vuelve a ejecutar.`);
      }
    }
    copyFileSync(file, file + ".bak");
  }
  cfg.mcpServers = { ...(cfg.mcpServers || {}), apimart: serverConfig(key) };
  writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
}

const major = Number(process.versions.node.split(".")[0]);
if (major < 18) {
  console.error(`Necesitas Node 18 o superior (tienes ${process.versions.node}).`);
  process.exit(1);
}

const key = await askKey();
if (!key) {
  console.error("No se indicó ninguna API key.");
  process.exit(1);
}
const problem = await checkKey(key);
if (problem) console.warn(`⚠ No pude verificar la key: ${problem}. Continúo de todas formas.`);
mkdirSync(outputDir, { recursive: true });

// 1. Antigravity
const agFile = join(homedir(), ".gemini", "antigravity", "mcp_config.json");
try {
  mergeJsonFile(agFile, key);
  console.log(`✔ Antigravity: ${agFile} (recarga los MCP servers en Antigravity)`);
} catch (e) {
  console.warn(`⚠ Antigravity: ${e.message}`);
}

// 2. Claude Code (ámbito de usuario)
const claude = spawnSync("claude", ["--version"], { encoding: "utf8", shell: process.platform === "win32" });
if (claude.status === 0) {
  spawnSync("claude", ["mcp", "remove", "apimart", "-s", "user"], { stdio: "ignore", shell: process.platform === "win32" });
  const add = spawnSync("claude", ["mcp", "add-json", "apimart", JSON.stringify(serverConfig(key)), "-s", "user"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (add.status === 0) console.log("✔ Claude Code: servidor 'apimart' añadido a nivel de usuario (sirve en cualquier carpeta y dentro de Warp).");
  else console.warn(`⚠ Claude Code: no se pudo añadir (${(add.stderr || add.stdout || "").trim()})`);
} else {
  console.log("· Claude Code no está instalado; lo omito.");
}

// 3. Warp: se guarda el JSON para pegarlo en Settings → AI → MCP Servers → Add
const warpFile = join(homedir(), ".apimart", "warp-mcp.json");
mkdirSync(dirname(warpFile), { recursive: true });
writeFileSync(warpFile, JSON.stringify({ mcpServers: { apimart: serverConfig(key) } }, null, 2) + "\n", { mode: 0o600 });
console.log(`✔ Warp: copia el contenido de ${warpFile} en Warp → Settings → AI → MCP Servers → Add.`);

console.log(`\nLos archivos generados se guardarán en: ${outputDir}`);
