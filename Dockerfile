FROM node:24-bookworm-slim

WORKDIR /app

# Chrome for Testing has no Linux arm64 build — use distro Chromium (amd64 + arm64).
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    fonts-liberation \
    fonts-noto-color-emoji \
    fonts-noto-cjk \
    fonts-freefont-ttf \
  && rm -rf /var/lib/apt/lists/*

ENV STORAGE_DIR=/storage
ENV AGENT_BROWSER_EXECUTABLE_PATH=/usr/bin/chromium
# Chrome's sandbox is unavailable in a container; /dev/shm is tiny by default.
ENV AGENT_BROWSER_ARGS="--no-sandbox,--disable-dev-shm-usage,--disable-gpu"

COPY package.json tsconfig.json ./
COPY src ./src

# npm 12 blocks dependency postinstalls unless listed in package.json allowScripts.
RUN npm install -g npm@12.2.2 \
  && npm install --foreground-scripts \
  && npm run build \
  && npm prune --omit=dev \
  && npm cache clean --force

ENTRYPOINT ["node", "dist/index.js"]
