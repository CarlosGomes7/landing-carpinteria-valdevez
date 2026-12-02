// Punto de entrada de la API: servidor HTTP sin dependencias. Variables de entorno en env.example.
import http from 'node:http';
import { createApi } from './api.mjs';

// En desarrollo, sin ALLOWED_ORIGINS, se acepta la landing local. En producción (Docker) hay que definirlo.
if (!process.env.ALLOWED_ORIGINS && process.env.NODE_ENV !== 'production') {
  process.env.ALLOWED_ORIGINS = 'http://127.0.0.1:4173,http://localhost:4173';
}
const handle = createApi();
const server = http.createServer((req, res) => { handle(req, res); });
server.requestTimeout = 120_000;
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => {
  console.log(`API Valdevez en http://${host}:${port}`);
  console.log(process.env.OPENROUTER_API_KEY ? 'Foto realista con IA: activada.' : 'Foto realista con IA: desactivada (falta OPENROUTER_API_KEY).');
  console.log(`Orígenes permitidos: ${process.env.ALLOWED_ORIGINS || '(ninguno)'}`);
});

const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
