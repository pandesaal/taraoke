# Tara-oke time

A kareoke web application for you to sing with friends at home!

## Prerequisites

- [Git](https://git-scm.com/downloads)
- [Node Package Manager (NPM)](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm)
- [Tauri](https://v2.tauri.app/start/prerequisites/)
- [Rust](https://rust-lang.org/tools/install/)

## Installation

### 1. Clone the repository

```bash
git clone <repo-url>
cd taraoke
```

### 2. Install dependencies

Run the following command in the project root to install Javascript dependencies and services:

```bash
npm install
```

### 3. Setup .env

For MacOS/Linux:

```bash
cp .env.example .env
```

For Windows:

```bash
copy .env.example .env
```

Replace `MONGODB_URI`and `MONGODB_DB` as needed, and fill in the `S3_*` bucket settings (see [File storage](#file-storage)).

## Running the Project

Start the web app:

```bash
npm run dev
```

Start the lobby server (rooms, queue and scores) in a second terminal. It listens on port `3001`; set `PORT` to change it, and `VITE_SERVER_URL` on the web app to point to it.

```bash
npm run server
```

## Songbook database

Songs are saved by the server in MongoDB, so they're kept when it restarts and shared by everyone using it. Set `MONGODB_URI` in `.env` (and `MONGODB_DB`, `taraoke` by default):

Song details go in the `songs` collection; their files go in the bucket (below).

## File storage

Song files (video, backing track, vocals, cover), highlight clips and profile photos are kept in an S3-compatible bucket: Cloudflare R2 in production, with a separate bucket for local development. Set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in `.env`. Without them the server still runs, but those files are unavailable.

Bucket layout: `songs/<songId>/<kind>-<id>`, `clips/<clipId>`, `avatars/<userId>-<id>`. Highlight clips are kept for 7 days: give the bucket a lifecycle rule that deletes `clips/` after 7 days (MongoDB removes their details on its own).

Songs saved in the browser by older versions of the app show up on the Songbook page with a button to move them to the server.

## Background videos

Songs uploaded as audio only (an MP3, for example) have no picture, so they play a looping background video behind the lyrics instead. Put `.mp4`, `.webm` or `.mov` files in `src/assets/backgrounds/` and they're picked up automatically, with no list to update. Each song always gets the same one, chosen from the song's ID. Keep them short, muted-friendly loops (a few MB each), since they're bundled with the app.

## Demo days

The server runs on Render's free plan, which sleeps after 15 minutes without traffic. Waking up takes about a minute and clears the server's file cache. Before a demo or UAT, point a free cron service (such as cron-job.org) at `https://<server>/health` every 10 minutes to keep it awake. One always-on free web service fits within Render's 750 free hours a month; static sites don't use any.

## Contributions

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) when contributing to the repository.

Format: `<type>: <short description>`

| Type       | When to use                                 |
| :--------- | :------------------------------------------ |
| `feat`     | New feature                                 |
| `fix`      | Bug fix                                     |
| `docs`     | Documentation updates                       |
| `refactor` | Code restructure (no new features or fixes) |
| `perf`     | Performance improvement                     |
| `chore`    | Maintenance & dependencies                  |

Any major changes made (updating required packages, more than 50% of a file restructured/refactored, etc.) must be informed through our communication channels.
