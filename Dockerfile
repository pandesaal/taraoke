# The Node server (lobby, songbook and lyrics transcription) for hosts like Render.
# The web app is deployed separately (e.g. Vercel) with VITE_SERVER_URL pointing here.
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

# The host sets PORT; 3001 is the local default.
EXPOSE 3001
CMD ["npx", "tsx", "server/index.ts"]
