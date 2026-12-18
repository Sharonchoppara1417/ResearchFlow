# ResearchFlow

ResearchFlow is a React + Vite workspace backed by an Express API and SQLite. QAssist uses the existing Google Gemini integration.

## Requirements

- Node.js 22.5 or later (`node:sqlite` is used by the backend)
- npm (included with Node.js)
- A Google Gemini API key to use QAssist

## Install and configure

From the project root, install the frontend dependencies:

```sh
npm install
```

Install the backend dependencies from the `server` folder:

```sh
cd server
npm install
cd ..
```

Create local environment files from the examples. From the project root:

```sh
cp server/.env.example server/.env
```

Set `GEMINI_API_KEY` in `server/.env` to your Google Gemini API key. Keep it out of frontend files and `VITE_` variables. The examples contain placeholders only.

The backend defaults to `127.0.0.1:5000`; the frontend API base URL defaults to `http://localhost:5000/api`. The optional settings are:

- Backend: `PORT` (default `5000`), `HOST` (default `127.0.0.1`), `DATABASE_PATH` (default `./data/researchflow.sqlite`, relative to `server/`), `CORS_ORIGINS` (comma-separated Vite origins), and `GEMINI_API_KEY`.
- Frontend: `VITE_API_BASE_URL` (default `http://localhost:5000/api`).

## Run locally

In one terminal, start the backend from the `server` folder:

```sh
cd server
npm start
```

The backend is available at `http://127.0.0.1:5000`.

In a second terminal, start the frontend from the project root:

```sh
npm run dev
```

Open the frontend at `http://localhost:5173`.

The backend creates the SQLite schema on startup without clearing existing data. The first frontend load imports legacy browser-stored workspace data only when the database is empty. The database file is stored under `server/data/` and is ignored by Git.

## Tests

Run backend API and persistence tests:

```sh
cd server
npm test
```

Run the frontend production build:

```sh
npm run build
```
Cloudfare deployment integration verified
