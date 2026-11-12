# The whole app for hosts like Render: the Node server (lobby, songbook and
# lyrics transcription) also serves the built web app, so both share one address.
# cmake and a C++ compiler are needed because nodejs-whisper builds whisper.cpp
# when the server starts.
FROM node:22-bookworm

RUN apt-get update \
	&& apt-get install -y --no-install-recommends cmake build-essential \
	&& rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Leave VITE_SERVER_URL unset: the app then talks to the server it was loaded from.
RUN npx vite build

# The host sets PORT; 3001 is the local default.
EXPOSE 3001
CMD ["npx", "tsx", "server/index.ts"]
