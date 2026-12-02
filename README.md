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

### Instalación en tu computadora (Claude Code, Warp y Antigravity)

Necesitas [Node.js](https://nodejs.org) 18 o superior y una API key de https://apimart.ai/keys.

```bash
git clone https://github.com/angrod56/mdc.git
cd mdc
node scripts/instalar-local.mjs
```

El instalador pide la key, la valida y:

- **Antigravity:** añade `apimart` a `~/.gemini/antigravity/mcp_config.json` (guarda una copia `.bak`). Recarga los MCP servers en Antigravity.
- **Claude Code:** registra `apimart` a nivel de usuario, así funciona en cualquier carpeta, también dentro de Warp.
- **Agente de Warp:** genera `~/.apimart/warp-mcp.json`; pega su contenido en Warp → Settings → AI → MCP Servers → Add.

Los archivos generados se guardan en `~/apimart-output`. No muevas la carpeta del repo después de instalar; si la mueves, vuelve a ejecutar el instalador.

Para actualizar el servidor más adelante, usa `git pull` dentro de `mdc`.

### Uso en Claude Code en la nube

El entorno `mdc` ya permite los dominios de APIMart y guarda la API key como secreto de red, así que `APIMART_API_KEY` puede quedar vacía. Si un resultado viene de un dominio nuevo y no se descarga, la herramienta devuelve la URL y el dominio que hay que permitir.
