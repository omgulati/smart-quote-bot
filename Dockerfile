FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client ./client
RUN npm run build
FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY docs ./docs
COPY scripts ./scripts
COPY --from=build /app/client/dist ./client/dist
RUN mkdir -p server/data && chown -R node:node /app
USER node
EXPOSE 3001
CMD ["node", "server/index.js"]
