// Límites de uso en memoria: por IP (ventana de una hora) y total diario, para acotar el gasto en IA.

export function createRateLimiter({ perIpHourly, dailyTotal, now = () => Date.now() }) {
  const hits = new Map(); // ip -> marcas de tiempo de la última hora
  let day = '';
  let used = 0;

  const today = () => new Date(now()).toISOString().slice(0, 10);

  return {
    /** Devuelve { ok: true } o { ok: false, reason, retryAfter } sin consumir cupo. */
    check(ip) {
      if (today() !== day) { day = today(); used = 0; }
      if (used >= dailyTotal) return { ok: false, reason: 'daily', retryAfter: 3600 };
      const hourAgo = now() - 3600_000;
      const list = (hits.get(ip) || []).filter(t => t > hourAgo);
      hits.set(ip, list);
      if (list.length >= perIpHourly) {
        return { ok: false, reason: 'ip', retryAfter: Math.ceil((list[0] + 3600_000 - now()) / 1000) };
      }
      return { ok: true };
    },
    /** Registra un uso real (solo cuando se llamó al proveedor). */
    consume(ip) {
      if (today() !== day) { day = today(); used = 0; }
      used += 1;
      hits.set(ip, [...(hits.get(ip) || []), now()]);
    },
    stats: () => ({ day, used, dailyTotal }),
  };
}
