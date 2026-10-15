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

then replace the values as needed.

## Running the Project

Start the web app:

```bash
npm run dev
```

Start the lobby server (rooms, queue and scores) in a second terminal. It listens on port `3001`; set `PORT` to change it, and `VITE_SERVER_URL` on the web app to point to it.

```bash
npm run server
```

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
