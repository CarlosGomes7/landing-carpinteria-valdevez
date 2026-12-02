// Copia el catálogo de puertas de la landing a la API, para que el prompt conozca los modelos nuevos.
// Uso (desde api/): npm run sync:catalog
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FROM = path.resolve(API, '../dist/puertas');
const TO = path.join(API, 'src/shared/puertas');

for (const file of ['catalog.js', 'state.js', 'watermark.js', 'sello-valdevez-v1.png']) {
  fs.copyFileSync(path.join(FROM, file), path.join(TO, file));
  console.log(`Copiado ${file}`);
}
