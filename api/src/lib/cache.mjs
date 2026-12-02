// Caché en disco de imágenes generadas: el mismo diseño en el mismo ambiente no se vuelve a pagar.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export function createImageCache(dir) {
  const fileFor = key => path.join(dir, `${crypto.createHash('sha256').update(key).digest('hex')}.json`);
  return {
    async get(key) {
      try {
        return JSON.parse(await fs.readFile(fileFor(key), 'utf8'));
      } catch {
        return null;
      }
    },
    async set(key, value) {
      await fs.mkdir(dir, { recursive: true });
      const target = fileFor(key);
      const temporary = target + '.' + crypto.randomUUID() + '.tmp';
      try {
        await fs.writeFile(temporary, JSON.stringify(value));
        await fs.rename(temporary, target);
      } finally {
        await fs.rm(temporary, { force: true });
      }
    },
  };
}
