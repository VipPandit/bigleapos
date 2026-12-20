FROM node:22-slim

# Set working directory
WORKDIR /app

# Copy package manifests first for layer caching
COPY package*.json ./

# Install dependencies (including devDeps needed for Vite build), then build later
RUN npm ci --include=dev

# Copy application source
COPY . .

# Build frontend bundle into dist/ and prune devDependencies (like mongodb-memory-server)
RUN npm run build && npm prune --omit=dev

# Ensure runtime data folder exists and is writable by UID 1000 (required by Hugging Face Spaces)
RUN mkdir -p /app/server/data/generated-images /app/server/data/uploads /app/server/data/chat_uploads \
    && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

CMD ["npm", "start"]
