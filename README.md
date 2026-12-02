# mdc

## APIMart en Claude Code

Servidor MCP (`mcp/apimart/server.mjs`, sin dependencias, Node 18+) para generar imágenes y videos con [APIMart](https://apimart.ai) desde Claude Code.

### Herramientas

- `apimart_generate_image`: texto a imagen y edición con referencias (Nano Banana, GPT-Image, Seedream, Flux, Kling…)
- `apimart_generate_video`: texto a video e imagen a video (Veo 3.1, Kling, Seedance, Hailuo, Wan…)
- `apimart_task_status`: consultar o descargar una tarea
- `apimart_upload_file`: subir un archivo local y obtener una URL para usarla como referencia
- `apimart_list_models` y `apimart_balance`

Los resultados se descargan en `apimart-output/` (ignorada por git).

### Uso en tu computadora

1. Crea una API key en https://apimart.ai/keys y expórtala antes de abrir Claude Code:
   ```bash
   export APIMART_API_KEY="sk-..."
   ```
2. Abre `claude` en la raíz de este repo y aprueba el servidor `apimart` de `.mcp.json` cuando te lo pregunte.
3. Pide algo como «genera una imagen de…», o usa `/mcp-apimart`.

### Uso en Claude Code en la nube

El entorno `mdc` ya permite los dominios de APIMart y guarda la API key como secreto de red, así que `APIMART_API_KEY` puede quedar vacía. Si un resultado viene de un dominio nuevo y no se descarga, la herramienta devuelve la URL y el dominio que hay que permitir.
