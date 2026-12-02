# API Valdevez

Servicio Node.js (sin dependencias de npm) que crea fotos realistas con IA para los configuradores del sitio. Hoy atiende puertas; está preparado para sumar cocinas, camas y otros productos.

## Rutas

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/health` | `{ ok: true }`: comprobación de salud para EasyPanel |
| GET | `/api/ai/status` | `{ enabled }`: la landing muestra «Ver foto realista» solo si es `true` |
| POST | `/api/ai/foto` | `{ image, cached, watermarked: true }` con la foto WebP sellada, a partir de `{ product, config, scene, image, door }` |

`config` es la misma consulta que comparte el configurador (por ejemplo `m=V09&w=caoba`) y `scene` el ambiente o `estudio`. El navegador envía dos JPEG:

- `image`: el ambiente con el vano vacío, recortado en vertical 3:4 alrededor de la puerta (o, en `estudio`, la maqueta 3D en 4:3 con las cotas).
- `door`: el alzado frontal exacto de la puerta, como plano de diseño.

Así el modelo tiene que construir y fotografiar la puerta dentro del vano, en lugar de retocar un render, que era lo que dejaba la foto con aspecto de dibujo. La API valida todo, arma el prompt en el servidor (`src/products/puertas.mjs`, con estilo de foto real de portafolio) y llama a OpenRouter (`src/ai/openrouter.mjs`, modelo por defecto `google/gemini-3-pro-image`). El visitante no puede escribir ni modificar el prompt.

## Seguridad y gasto

- **CORS:** solo los orígenes de `ALLOWED_ORIGINS`. Cualquier otro sitio recibe 403 antes de gastar.
- **Límites:** `AI_PER_IP_HOURLY` por visitante, `AI_DAILY_LIMIT` en total por día y `AI_MAX_CONCURRENT` pedidos a la vez.
- **Caché en disco** (`AI_CACHE_DIR`): el mismo diseño en el mismo ambiente no se paga dos veces.
- **Errores:** los errores del proveedor no exponen detalles ni la clave al visitante.

## Local

La API necesita FFmpeg con el codificador WebP en el PATH para grabar el sello oficial en los píxeles. Docker lo instala al construir la imagen. La caché conserva la generación original de forma privada. La primera consulta a una foto antigua prepara su copia con marca sin volver a llamar a OpenRouter.

```bash
cp env.example .env      # y completar OPENROUTER_API_KEY
npm run dev              # http://127.0.0.1:8787
npm test                 # pruebas con OpenRouter simulado (no gastan créditos)
```

Sin `ALLOWED_ORIGINS` y fuera de producción, la API acepta la landing local (`http://127.0.0.1:4173`). La landing, en local, llama sola a `http://127.0.0.1:8787`.

## Despliegue en EasyPanel

En el mismo proyecto de EasyPanel, crear un servicio **App** nuevo (además del de la landing):

1. **Source:** GitHub, el repositorio `landing-carpinteria-valdevez`, rama `main`, **Build path `/api`**, Dockerfile `Dockerfile`.
2. **Environment:** copiar las variables de `env.example`, con la clave real de OpenRouter y `ALLOWED_ORIGINS=https://carpinteriavaldevez.online,https://www.carpinteriavaldevez.online`.
3. **Domains:** `api.carpinteriavaldevez.online` → puerto `8787` (y en Cloudflare, un registro DNS `api` apuntando al servidor de EasyPanel).
4. **Mounts:** un volumen en `/app/data` para conservar la caché de fotos entre despliegues.
5. Activar el despliegue automático al hacer push (igual que en la landing).

La landing toma la dirección de la API de `<meta name="valdevez-api">` en `dist/puertas/index.html`.

## Catálogo

El prompt usa una copia del catálogo de la landing (`src/shared/puertas/`). Cuando se agregan modelos o maderas en `dist/puertas/`, ejecutar `npm run sync:catalog`. Si la copia queda desactualizada, una prueba lo detecta.

## Nuevos productos

Crear `src/products/<producto>.mjs` con `{ id, scenes, parse, cacheKey, prompt }` y registrarlo en `src/products/index.mjs`.
