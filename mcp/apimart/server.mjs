#!/usr/bin/env node
// Servidor MCP (stdio) para APIMart: genera imágenes y videos y descarga los resultados.
// Sin dependencias: requiere Node >= 18.
//
// Variables de entorno:
//   APIMART_API_KEY     API key de APIMart (https://apimart.ai/keys). Obligatoria en local.
//   APIMART_BASE_URL    Por defecto https://api.apimart.ai
//   APIMART_OUTPUT_DIR  Carpeta donde se guardan los archivos. Por defecto ./apimart-output

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { createInterface } from "node:readline";

const BASE_URL = (process.env.APIMART_BASE_URL || "https://api.apimart.ai").replace(/\/+$/, "");
const API_KEY = process.env.APIMART_API_KEY || "";
const OUTPUT_DIR = resolve(process.env.APIMART_OUTPUT_DIR || "apimart-output");
const SERVER_INFO = { name: "apimart", version: "1.0.0" };

// ---------------------------------------------------------------- HTTP

async function api(method, path, { json, form, query } = {}) {
  const url = new URL(BASE_URL + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers = { Authorization: `Bearer ${API_KEY || "proxy-injected"}` };
  let body;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok || (data && data.error)) {
    const err = data?.error || {};
    let msg = `APIMart ${res.status}: ${err.message || text.slice(0, 500)}`;
    if (res.status === 401) msg += " — revisa APIMART_API_KEY.";
    if (res.status === 402) msg += " — saldo insuficiente, recarga en apimart.ai.";
    throw new Error(msg);
  }
  return data;
}

// Las respuestas vienen como {code, data}; devuelve data si existe.
const unwrap = (r) => (r && typeof r === "object" && "data" in r ? r.data : r);

function extractTaskIds(resp) {
  const d = unwrap(resp);
  const list = Array.isArray(d) ? d : [d];
  return list.map((x) => x?.task_id || x?.id).filter(Boolean);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTask(taskId) {
  return unwrap(await api("GET", `/v1/tasks/${encodeURIComponent(taskId)}`, { query: { language: "es" } }));
}

async function waitForTask(taskId, { maxWaitSeconds, intervalSeconds }) {
  const deadline = Date.now() + maxWaitSeconds * 1000;
  let task;
  for (;;) {
    task = await getTask(taskId);
    if (["completed", "failed", "cancelled"].includes(task?.status)) return task;
    if (Date.now() >= deadline) return task;
    await sleep(intervalSeconds * 1000);
  }
}

function resultUrls(task) {
  const r = task?.result || {};
  const urls = [];
  for (const kind of ["images", "videos", "audios"]) {
    for (const item of r[kind] || []) {
      const u = item?.url ?? item;
      for (const x of Array.isArray(u) ? u : [u]) if (typeof x === "string") urls.push({ kind, url: x });
    }
  }
  return urls;
}

async function downloadResults(task, subdir) {
  const urls = resultUrls(task);
  if (!urls.length) return [];
  const dir = join(OUTPUT_DIR, subdir);
  await mkdir(dir, { recursive: true });
  const saved = [];
  for (const [i, { kind, url }] of urls.entries()) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let ext = extname(new URL(url).pathname).split("?")[0];
      if (!ext) ext = kind === "videos" ? ".mp4" : kind === "audios" ? ".mp3" : ".png";
      const file = join(dir, `${task.id || "task"}_${i}${ext}`);
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      saved.push({ url, file });
    } catch (e) {
      saved.push({
        url,
        error: `No se pudo descargar (${e.message}). La URL sigue siendo válida; si estás en un entorno con red restringida, permite el dominio ${new URL(url).host}.`,
      });
    }
  }
  return saved;
}

function summarize(task, files) {
  const out = {
    task_id: task?.id,
    status: task?.status,
    progress: task?.progress,
    cost: task?.cost,
    credits_cost: task?.credits_cost,
    actual_time: task?.actual_time,
    estimated_time: task?.estimated_time,
  };
  if (task?.error) out.error = task.error;
  if (files?.length) out.files = files;
  else {
    const urls = resultUrls(task).map((u) => u.url);
    if (urls.length) out.urls = urls;
  }
  if (task && !["completed", "failed", "cancelled"].includes(task.status)) {
    out.note = "La tarea sigue en curso. Consulta luego con apimart_task_status usando este task_id.";
  }
  return out;
}

async function submitAndMaybeWait(endpoint, body, { wait, maxWaitSeconds, intervalSeconds, subdir }) {
  const resp = await api("POST", endpoint, { json: body });
  const ids = extractTaskIds(resp);
  if (!ids.length) return { raw_response: resp };
  if (!wait) return { task_ids: ids, note: "Tarea enviada. Usa apimart_task_status para ver el resultado." };
  const results = [];
  for (const id of ids) {
    const task = await waitForTask(id, { maxWaitSeconds, intervalSeconds });
    const files = task?.status === "completed" ? await downloadResults(task, subdir) : [];
    results.push(summarize({ id, ...task }, files));
  }
  return results.length === 1 ? results[0] : { results };
}

function buildBody(args, keys) {
  const body = { ...(args.extra || {}) };
  for (const k of keys) if (args[k] !== undefined && args[k] !== null && args[k] !== "") body[k] = args[k];
  return body;
}

// ---------------------------------------------------------------- Herramientas

const commonWait = {
  wait: { type: "boolean", description: "Esperar a que termine y descargar el resultado (por defecto true)." },
  max_wait_seconds: { type: "integer", description: "Tiempo máximo de espera antes de devolver el task_id." },
};
const extraParam = {
  extra: {
    type: "object",
    description:
      "Parámetros extra específicos del modelo, enviados tal cual en el cuerpo (p. ej. {\"mode\":\"pro\"}, {\"generate_audio\":true}, {\"google_search\":true}). Consulta la doc del modelo en docs.apimart.ai.",
    additionalProperties: true,
  },
};

const TOOLS = [
  {
    name: "apimart_generate_image",
    description:
      "Genera imágenes con APIMart (POST /v1/images/generations). Modelos de ejemplo: gemini-3.1-flash-image-preview (Nano Banana 2), gemini-3-pro-image-preview (Nano Banana Pro), gpt-image-2, seedream-4.5, flux-2, qwen-image, z-image-turbo, kling-v4-image. Para editar o usar referencias, pasa image_urls (URLs públicas; sube archivos locales con apimart_upload_file). Devuelve las rutas locales de los archivos descargados.",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string", description: "ID del modelo, p. ej. gemini-3.1-flash-image-preview." },
        prompt: { type: "string" },
        size: { type: "string", description: "Relación de aspecto o tamaño según el modelo: 1:1, 16:9, 9:16, 4:5, 3:4, auto, 1024x1024…" },
        resolution: { type: "string", description: "Resolución si el modelo la admite: 0.5K, 1K, 2K, 4K." },
        n: { type: "integer", description: "Número de imágenes." },
        image_urls: { type: "array", items: { type: "string" }, description: "Imágenes de referencia (URLs o data:base64)." },
        ...extraParam,
        ...commonWait,
      },
      required: ["model", "prompt"],
    },
    async run(a) {
      const body = buildBody(a, ["model", "prompt", "size", "resolution", "n", "image_urls"]);
      return submitAndMaybeWait("/v1/images/generations", body, {
        wait: a.wait !== false,
        maxWaitSeconds: a.max_wait_seconds ?? 300,
        intervalSeconds: 3,
        subdir: "images",
      });
    },
  },
  {
    name: "apimart_generate_video",
    description:
      "Genera videos con APIMart (POST /v1/videos/generations). Modelos de ejemplo: veo3.1-fast, veo3.1-quality, seedance-2.0, kling-v3, kling-v4, MiniMax-Hailuo-2.3, wan2.6, vidu-q3-pro, grok-imagine. Imagen a video: pasa image_urls. Los videos tardan varios minutos; si se agota la espera, devuelve el task_id para consultarlo con apimart_task_status.",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string", description: "ID del modelo, p. ej. veo3.1-fast o kling-v3." },
        prompt: { type: "string" },
        duration: { type: "integer", description: "Duración en segundos (según el modelo: 4, 5, 8, 10…)." },
        aspect_ratio: { type: "string", description: "16:9, 9:16, 1:1… (Veo, Kling y otros)." },
        size: { type: "string", description: "Relación de aspecto para modelos que usan 'size' (p. ej. seedance)." },
        resolution: { type: "string", description: "480p, 720p, 1080p… si el modelo lo admite." },
        image_urls: { type: "array", items: { type: "string" }, description: "Imagen(es) de referencia o primer/último fotograma." },
        ...extraParam,
        ...commonWait,
      },
      required: ["model", "prompt"],
    },
    async run(a) {
      const body = buildBody(a, ["model", "prompt", "duration", "aspect_ratio", "size", "resolution", "image_urls"]);
      return submitAndMaybeWait("/v1/videos/generations", body, {
        wait: a.wait !== false,
        maxWaitSeconds: a.max_wait_seconds ?? 600,
        intervalSeconds: 10,
        subdir: "videos",
      });
    },
  },
  {
    name: "apimart_task_status",
    description: "Consulta una tarea de APIMart (GET /v1/tasks/{task_id}). Si está completada, descarga los archivos (download=true por defecto).",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        download: { type: "boolean", description: "Descargar los resultados si la tarea terminó (por defecto true)." },
        wait_seconds: { type: "integer", description: "Si se indica, sigue consultando hasta este tiempo máximo." },
      },
      required: ["task_id"],
    },
    async run(a) {
      const task = a.wait_seconds
        ? await waitForTask(a.task_id, { maxWaitSeconds: a.wait_seconds, intervalSeconds: 5 })
        : await getTask(a.task_id);
      const full = { id: a.task_id, ...task };
      const isVideo = (full.result?.videos || []).length > 0;
      const files =
        full.status === "completed" && a.download !== false
          ? await downloadResults(full, isVideo ? "videos" : "images")
          : [];
      return summarize(full, files);
    },
  },
  {
    name: "apimart_upload_file",
    description:
      "Sube un archivo local (imagen, video o audio) a APIMart y devuelve una URL pública para usarla en image_urls u otros parámetros de referencia. Imágenes: JPEG/PNG/GIF/WebP hasta 30 MB.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Ruta del archivo local." },
        kind: { type: "string", enum: ["images", "videos", "audios"], description: "Tipo de archivo (por defecto images)." },
        retention_days: { type: "integer", description: "Días que se conserva el archivo (por defecto 3)." },
      },
      required: ["path"],
    },
    async run(a) {
      const buf = await readFile(a.path);
      const form = new FormData();
      form.append("file", new Blob([buf]), basename(a.path));
      return unwrap(
        await api("POST", `/v1/uploads/${a.kind || "images"}`, { form, query: { retention_days: a.retention_days ?? 3 } })
      );
    },
  },
  {
    name: "apimart_list_models",
    description: "Lista los IDs de modelos disponibles en APIMart. Usa 'filter' para buscar (p. ej. 'veo', 'kling', 'image', 'seedance').",
    inputSchema: {
      type: "object",
      properties: { filter: { type: "string", description: "Texto a buscar en el ID del modelo." } },
    },
    async run(a) {
      const data = unwrap(await api("GET", "/v1/models"));
      let ids = (Array.isArray(data) ? data : []).map((m) => m.id);
      if (a.filter) ids = ids.filter((id) => id.toLowerCase().includes(a.filter.toLowerCase()));
      return { count: ids.length, models: ids };
    },
  },
  {
    name: "apimart_balance",
    description: "Muestra el saldo de la cuenta de APIMart (GET /v1/user/balance).",
    inputSchema: { type: "object", properties: {} },
    async run() {
      return unwrap(await api("GET", "/v1/user/balance"));
    },
  },
];

// ---------------------------------------------------------------- MCP sobre stdio (JSON-RPC por líneas)

function send(msg) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
}

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    switch (method) {
      case "initialize":
        return send({
          id,
          result: {
            protocolVersion: params?.protocolVersion || "2025-06-18",
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        });
      case "ping":
        return send({ id, result: {} });
      case "tools/list":
        return send({
          id,
          result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) },
        });
      case "tools/call": {
        const tool = TOOLS.find((t) => t.name === params?.name);
        if (!tool) return send({ id, error: { code: -32602, message: `Herramienta desconocida: ${params?.name}` } });
        try {
          const out = await tool.run(params.arguments || {});
          return send({ id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] } });
        } catch (e) {
          return send({ id, result: { isError: true, content: [{ type: "text", text: String(e.message || e) }] } });
        }
      }
      default:
        if (isRequest) send({ id, error: { code: -32601, message: `Método no soportado: ${method}` } });
    }
  } catch (e) {
    if (isRequest) send({ id, error: { code: -32603, message: String(e.message || e) } });
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: "Parse error" } });
  }
  handle(msg);
});
