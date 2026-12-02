import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WATERMARK } from '../shared/puertas/watermark.js';

const seal = fileURLToPath(new URL(`../shared/puertas/${WATERMARK.file}`, import.meta.url));
const decoders = { png: 'png', jpeg: 'mjpeg', webp: 'webp' };
const filter = `[1:v][0:v]scale2ref=w='max(1,round(min(iw,ih)*${WATERMARK.width}))':h='max(1,round(ow/mdar))':flags=lanczos[seal][photo];`
  + `[photo][seal]overlay=x='(W-w)/2':y='H*${WATERMARK.centerY}-h/2':format=auto,format=yuv420p[output]`;

/** Solo recibe la foto devuelta por el proveedor o por la caché privada. */
export async function watermarkPhoto(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const mime = /^data:image\/(jpeg|png|webp);base64$/.exec(dataUrl.slice(0, comma));
  if (!mime || comma < 0) throw Error('Formato de foto no admitido.');
  const input = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  const args = [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '1', '-max_pixels', '20000000',
    '-f', 'image2pipe', '-c:v', decoders[mime[1]], '-i', 'pipe:0', '-i', seal,
    '-filter_complex_threads', '1', '-filter_complex', filter, '-map', '[output]', '-frames:v', '1',
    '-c:v', 'libwebp', '-quality', '92', '-compression_level', '5', '-threads', '1', '-f', 'image2pipe', 'pipe:1',
  ];
  const bytes = await new Promise((resolve, reject) => {
    const child = execFile('ffmpeg', args, { encoding: 'buffer', maxBuffer: 20_000_000, timeout: 30_000, windowsHide: true }, (error, output) => {
      if (error) reject(error);
      else resolve(output);
    });
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') throw Error('No se pudo crear la foto sellada.');
  return `data:image/webp;base64,${bytes.toString('base64')}`;
}
