FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY public ./public
COPY api ./api
COPY lib ./lib
COPY cloud-server.mjs ./
CMD ["node", "cloud-server.mjs"]
