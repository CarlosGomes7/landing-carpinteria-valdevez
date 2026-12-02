FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8787
ENV AI_CACHE_DIR=/app/data/ai-cache

# Sin dependencias de npm: solo el código de la API.
# OPENROUTER_API_KEY, ALLOWED_ORIGINS y los límites se definen en las variables de entorno de EasyPanel (ver env.example).
COPY package.json ./
COPY src ./src
RUN apk add --no-cache ffmpeg && mkdir -p /app/data && chown node:node /app/data

USER node

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.mjs"]
