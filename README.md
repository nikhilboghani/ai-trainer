# Personal Knowledge-Based AI Trainer

Full-stack AI trainer application with a Prisma-backed TypeScript API and a Next.js frontend.

## Structure

```text
backend/
  prisma/                 PostgreSQL + pgvector schema and migrations
  src/                    Express, services, repositories, OpenAI integrations
frontend/
  src/app/                Next.js trainer console
  src/lib/api.ts          Standard fetch client and SSE parser
docker-compose.yml       PostgreSQL, backend API, frontend
package.json             Root workspace scripts
```

## Backend

- Node.js, TypeScript, Express
- Prisma ORM for normal database operations
- PostgreSQL with pgvector
- OpenAI Responses API and Embeddings API
- PDF, DOCX, and TXT ingestion
- SSE streaming chat
- Conversation history and summaries

The only Prisma raw execution is isolated in `backend/src/repositories/embeddingRepository.ts` for pgvector `vector` writes and cosine similarity search, because Prisma does not expose those vector operators as standard model methods.

## Frontend

- Next.js app in `frontend/`
- Document upload, list, delete, and re-index controls
- Streaming chat UI
- Source chips from retrieved document chunks
- Conversation reload and clear actions
- Backend health state and persisted active conversation
- API calls use `NEXT_PUBLIC_API_BASE_URL` directly
- Microphone recording with Whisper transcription and optional spoken assistant responses

## Quick Start

1. Copy `backend/.env.example` to `backend/.env` and set `OPENAI_API_KEY`.
2. Copy `frontend/.env.example` to `frontend/.env.local` if you need a custom backend URL.
3. Install workspace dependencies:

```bash
npm install
```

4. Start PostgreSQL:

```bash
docker compose up postgres -d
```

5. Run migrations:

```bash
npm run migrate
```

6. Start the backend and frontend in two terminals:

```bash
npm run dev:backend
npm run dev:frontend
```

The backend runs on `http://localhost:3000`.
The frontend runs on `http://localhost:3001`.

In local development, set `frontend/.env.local` to:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:3000
```

Voice uses backend endpoints:

- `POST /voice/transcribe` with multipart `audio`
- `POST /voice/speech` with JSON `{ "text": "..." }`

## Docker

```bash
docker compose up --build
```

The frontend container is exposed at `http://localhost:3001`.

## Verification

```bash
npm run typecheck
npm run build
```

Both commands validate the backend and frontend workspaces.
