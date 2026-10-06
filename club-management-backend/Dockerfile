# Club Management backend — production image (Node 22 + Express + pg driver only)
FROM docker.io/library/node:22-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM base AS release
RUN addgroup -S app && adduser -S app -G app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY openapi.yaml ./
USER app
EXPOSE 3000
CMD ["node", "src/server.js"]
