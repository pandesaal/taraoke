# The whole app for hosts like Render: the Node server (lobby and songbook)
# also serves the built web app, so both share one address.
# No whisper here: adding songs (and lyrics transcription) only happens locally.
FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Leave VITE_SERVER_URL unset: the app then talks to the server it was loaded from.
RUN npx vite build

ENV NODE_ENV=production
# The host sets PORT; 3001 is the local default.
EXPOSE 3001
CMD ["npx", "tsx", "server/index.ts"]
