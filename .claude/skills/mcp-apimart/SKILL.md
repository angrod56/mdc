---
name: mcp-apimart
description: Genera imágenes y videos con APIMart (Nano Banana, GPT-Image, Seedream, Flux, Veo 3, Kling, Seedance, Hailuo, Wan…) usando el servidor MCP "apimart" de este repo. Usar cuando el usuario pida crear, editar o animar una imagen, generar un video, hacer imagen-a-video, o consultar el saldo o los modelos de APIMart.
---

# APIMart: imágenes y videos

Usa las herramientas del servidor MCP `apimart`:

| Herramienta | Para qué |
|---|---|
| `apimart_generate_image` | Texto a imagen o edición con referencias (`image_urls`). |
| `apimart_generate_video` | Texto a video o imagen a video (`image_urls`). |
| `apimart_task_status` | Consultar o descargar una tarea por `task_id`. |
| `apimart_upload_file` | Subir un archivo local y obtener una URL pública para usar como referencia. |
| `apimart_list_models` | Ver los IDs de modelos (usa `filter`). |
| `apimart_balance` | Ver el saldo. |

## Flujo

1. Si el usuario no dice qué modelo usar, elige según el caso:
   - Imagen rápida y barata: `gemini-3.1-flash-lite-image`
   - Imagen de calidad o edición con referencias: `gemini-3.1-flash-image-preview` (Nano Banana 2) o `gemini-3-pro-image-preview` (Nano Banana Pro)
   - Imagen con texto legible o estilo publicitario: `gpt-image-2`
   - Video con audio y alta calidad: `veo3.1-fast` (8 s)
   - Video general / imagen a video: `kling-v3`, `seedance-2.0`, `MiniMax-Hailuo-2.3`
   Si dudas del ID exacto, llama a `apimart_list_models` con un `filter`.
2. Si el usuario da una imagen local como referencia, súbela primero con `apimart_upload_file` y pasa la URL en `image_urls`.
3. Los parámetros propios de cada modelo (p. ej. `mode`, `generate_audio`, `google_search`, `negative_prompt`) van en `extra`. La doc de cada modelo está en https://docs.apimart.ai (índice: https://docs.apimart.ai/_llms/en/api-manual.txt).
4. Las imágenes suelen tardar segundos. Los videos tardan minutos: si la herramienta devuelve `status` distinto de `completed`, usa `apimart_task_status` con el `task_id` (puedes pasar `wait_seconds`).
5. Los archivos se guardan en `apimart-output/images` y `apimart-output/videos`. Muestra al usuario la ruta y, para imágenes, ábrela con Read para revisarla.
6. Informa del `cost` de cada tarea. Antes de lanzar varios videos o lotes grandes, confirma con el usuario porque gastan saldo.
