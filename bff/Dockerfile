# Multi-stage build for the Express BFF.
# Targets Node 22 LTS. better-sqlite3 needs a build toolchain at install
# time, so we use the full slim base for npm install and copy the prebuilt
# tree into a smaller runtime layer.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json ./
RUN npm install --omit=dev

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
# SQLite needs a place to put per-user .db files. Mount a Railway volume here.
ENV DATA_DIR=/data
RUN mkdir -p /data/users && chown -R node:node /data

COPY --from=deps /app/node_modules ./node_modules
COPY . .

USER node
EXPOSE 3001
CMD ["node", "server.js"]
