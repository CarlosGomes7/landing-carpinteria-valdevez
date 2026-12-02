# Carpintería Valdevez

Landing estática en español, basada en la opción 2 aprobada: título centrado, crema y oliva, retrato personalizado de Porfirio bajo la llamada a WhatsApp y galería de inspiración.

## Vista local

Requiere Node.js. Ejecutar `node serve.mjs` y abrir `http://127.0.0.1:4173`.

## Retrato

El retrato de Porfirio es estático. Se retiraron el efecto de deformación facial, el seguimiento del cursor, su aviso y el control de pausa. Se conservan las transiciones de entrada del contenido.

## Contenido y contacto

WhatsApp: +58 414 0331941, tomado del material de marca compartido. Instagram: @carpinteriavaldevez. No hay formularios ni almacenamiento de datos. Los enlaces abren la conversación para que el visitante envíe su consulta. La galería reúne fotografías de trabajos y del taller compartidas por Carpintería Valdevez. Las muestras de madera son texturas ilustrativas, no una identificación botánica.

## Archivos

- `dist/index.html`: contenido y enlaces.
- `dist/styles.css`: diseño responsive y entradas animadas.
- `dist/centered-hero.css`: composición de la opción 2 y adaptación móvil.
- `dist/assets/porfirio-centered.webp`: escena optimizada de 123 KB; PNG conservado como original.
- `dist/motion-math.js`: coordenadas y amortiguación.
- `dist/assets/`: arte local optimizado para web.
- `verify.mjs`: comprobaciones de mapeo del cursor y recursos.

Validación: `node verify.mjs`; `node --check dist/app.js`.

## Optimización de carga y SEO (2026-10-02)

La galería usa 17 copias WebP de hasta 1280 píxeles (1,42 MB en total frente a 9,08 MB de los originales), con dimensiones explícitas y carga diferida desde el HTML. Los originales se conservan. El favicon y el icono de Apple tienen tamaños específicos; el logo de los datos estructurados usa una copia de 512 píxeles. Los videos tienen `preload="none"` para evitar descargar metadatos antes de reproducirse; sus portadas todavía pueden descargarse. El encabezado de trabajos identifica el servicio y Caracas. Se conserva el título, la descripción, la URL canónica y el marcado LocalBusiness, incorporando el año de fundación ya visible en la página.

Después de publicar, repetir Lighthouse móvil y escritorio sin extensiones. Estos cambios no constituyen una nueva medición de Lighthouse ni garantizan posiciones en Google.

Comparación visual e interacciones: `design-qa.md` y capturas en `output/`.

## Configurador de puertas (2026-12-01)

`/puertas/` permite al cliente armar su puerta y verla en vivo: modelo (V01–V50 de la guía de 50 modelos y V51–V62 nuevos: lamas, vidrio, holandesa, corrediza de granero, plegable, ranuradas, pivotante lisa, rombos), diseño libre (filas × columnas × relleno), hojas, perfil de tableros, número de tablas, vidrio, bastidor, madera, acabado, herrajes, lado, mirilla, medidas, marco, cantidad y ubicación. Todo el diseño queda en la URL, así que se puede compartir un enlace con un diseño ya armado (por ejemplo `/puertas/?m=V21&w=caoba`; `?cat=entrada` abre el catálogo filtrado). El botón «Cotizar este diseño» abre WhatsApp con la ficha y el enlace; también se puede copiar el enlace o descargar una imagen PNG. No guarda datos ni usa formularios de envío.

- `dist/puertas/catalog.js`: modelos, maderas, acabados y herrajes. Para agregar un modelo se añade una línea `m(...)` con su composición de filas y columnas.
- `dist/puertas/state.js`: valores por defecto, validación de parámetros y texto de WhatsApp.
- `dist/puertas/render.js` y `render-parts.js`: dibujo SVG en centímetros, con textura fotográfica de la madera y relieve iluminado.
- `dist/puertas/configurator.js` y `configurator.css`: interfaz.

### Ambientes fotográficos

La vista «Ambientes» muestra la puerta configurada dentro de 3 fotos: entrada de apartamento, dormitorio y oficina para puertas sencillas; entrada de casa, salón y sala de reuniones para dobles o anchas (proporción mayor a 0,6). Las fotos son ilustrativas, generadas con IA (Figma, archivo «Valdevez · Imágenes configurador de puertas»), con el vano pintado de magenta. La vista «Plano con medidas» conserva el dibujo con cotas.

- `scripts/escenas/process-scenes.mjs` (requiere ffmpeg): detecta las 4 esquinas del vano magenta, limpia el tono magenta del piso, mide la luz junto al vano y exporta `dist/puertas/escenas/*.webp` y `scenes.json`; también convierte las texturas de `tmp/escenas/tex/` a `dist/puertas/texturas/`. Los PNG originales están en `tmp/escenas/` (no se versionan).
- `dist/puertas/scenes.js`: monta la puerta sobre la foto con una transformación proyectiva, agrega luz del ambiente, sombra en los bordes y reflejo en pisos brillantes; también compone la imagen descargable.
- La madera usa texturas fotográficas (`dist/puertas/texturas/`) en lugar de color plano; los tintes se multiplican sobre la textura y las lacas la cubren.
- Relieve: junto con la puerta se dibuja un mapa de alturas en grises (superficie, rebajes, ranuras, biseles, lamas) que un filtro de iluminación (`reliefDefs` en `render-parts.js`) convierte en luces y sombras. Así se leen tablas, tableros y molduras aun cuando la puerta se ve pequeña en la foto. La profundidad se ajusta con `surfaceScale`.

La foto principal se acerca a la puerta (ocupa el 80 % del alto) y el botón «Ver ambiente completo» muestra la foto entera. La vista «3D con medidas» (`dist/puertas/door3d.js`) muestra la puerta flotando, girada para ver su espesor, con sombra y cotas de ancho, alto y espesor; se gira arrastrando.

Para agregar un ambiente: generar la foto con el vano en magenta puro (#FF00FF), guardarla como `tmp/escenas/<id>.png`, añadirla a `SCENES` en el script y ejecutarlo.

## Repositorio: landing + API

Este repositorio contiene dos servicios que se despliegan por separado en EasyPanel:

| Servicio | Carpeta | Dockerfile | Puerto | Dominio |
|---|---|---|---|---|
| Landing (estática) | `/` | `Dockerfile` | 4173 | carpinteriavaldevez.online |
| API (fotos con IA) | `/api` | `api/Dockerfile` | 8787 | api.carpinteriavaldevez.online |

- **Foto realista con IA:** el botón «Ver foto realista» del configurador llama a la API (`dist/puertas/ai-photo.js`). La dirección sale de `<meta name="valdevez-api">` en `dist/puertas/index.html`; en local se usa `http://127.0.0.1:8787`. Si la API no responde o no tiene clave, el botón no aparece. Detalles, variables y pasos de EasyPanel: `api/README.md`.
- **Integración continua:** `.github/workflows/ci.yml` ejecuta `node verify.mjs`, las pruebas de la API y construye las dos imágenes Docker en cada push. El despliegue lo hace EasyPanel en cada push a `main`, un servicio por carpeta.
- **Local:** `node serve.mjs` (landing) y, en otra terminal, `cd api && npm run dev` (API). `npm test` en la raíz prueba ambos.

La guía PDF (`docs/Valdevez_guia_62_modelos_puertas.pdf`, 15 páginas) se genera desde el mismo catálogo con `node scripts/guia/build-guide.mjs` (usa Edge o Chrome sin interfaz). Cada modelo enlaza a su diseño en el configurador y, en V01–V50, a la referencia externa de la guía original (`scripts/guia/references.mjs`). Al agregar modelos al catálogo basta con volver a ejecutar el script.

La portada enlaza el configurador desde la navegación y la sección «Diseña tu puerta». `node verify.mjs` renderiza todos los modelos y comprueba que la URL reproduzca el diseño.

La configuración de Sites está en `.openai/hosting.json` (publica solo archivos estáticos: ahí no existe la API). La landing no requiere dependencias, claves API ni un proceso de compilación; la clave de OpenRouter vive solo en la API.
