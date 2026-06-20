# Smart FAQ Platform

An automated, community-driven knowledge base web application that synchronises with the live Vicharanashala Internship FAQ at [samagama.in/internship/faq](https://samagama.in/internship/faq), captures and groups user queries using semantic similarity, and promotes them to an admin review queue for AI-assisted answer drafting and approval.

> **Stack:** PostgreSQL · Express.js · React (Next.js) · Node.js · Prisma ORM

---

## Architecture

```
smart-faq-platform/
├── frontend/          Next.js 16 + React 19 + TypeScript + Tailwind CSS
└── backend/           Express.js + Prisma ORM + Node.js
    └── src/
        ├── server.js          Express entry point
        ├── config/prisma.js   Prisma Client connection
        ├── controllers/       Business logic
        ├── routes/            API router definitions
        ├── middlewares/       Auth (JWT), error handler, validators
        ├── services/          Similarity, clustering, scraper
        ├── ai/                OpenAI embeddings + GPT-4o drafting
        ├── jobs/              node-cron scheduler (hourly cluster + daily scrape)
        └── utils/             Winston logger
```

---

## Prerequisites

| Requirement | Version |
|---|---|
| Node.js | v18 or higher (tested on v22) |
| PostgreSQL | Running locally (default port 5432) |
| npm | v9 or higher |

---

## Quick Start

### 1 — Backend

```bash
cd backend

# Copy environment config
cp .env.example .env
# Edit .env — set DATABASE_URL, ADMIN_SECRET, JWT_SECRET, OPENAI_API_KEY

# Install dependencies
npm install

# Push the schema to PostgreSQL database and generate client
npx prisma db push

# Start development server (auto-restart on file changes)
npm run dev
```

Backend API starts at **`http://localhost:8000`**

### 2 — Frontend

Open a second terminal:

```bash
cd frontend

# Copy env
cp .env.local.example .env.local
# Edit if your backend runs on a different host/port

# Install dependencies
npm install

# Start Next.js dev server
npm run dev
```

Frontend starts at **`http://localhost:3000`**

---

## Environment Variables

### `backend/.env`

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8000` | Express server port |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/smart_faq?schema=public` | PostgreSQL connection string |
| `ADMIN_SECRET` | `dev-secret-token` | Secret used to obtain a JWT from `POST /api/admin/login` |
| `JWT_SECRET` | *(change in production!)* | HMAC secret used to sign and verify admin JWTs |
| `OPENAI_API_KEY` | *(blank)* | OpenAI key for real embeddings + GPT-4o drafting. If blank, deterministic hash fallback is used. |
| `SIMILARITY_MATCH_THRESHOLD` | `0.82` | Cosine similarity score above which a submitted question returns an instant FAQ match |
| `CLUSTER_THRESHOLD` | `5` | Number of similar questions required before a cluster is promoted to the admin review queue |
| `SAMAGAMA_FAQ_URL` | `https://samagama.in/internship/faq` | Source URL for the live FAQ scraper |
| `SCRAPE_INTERVAL_HOURS` | `24` | How often the background scraper runs |

### `frontend/.env.local`

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Base URL of the Express backend |

---

## Admin Dashboard

1. Navigate to **`http://localhost:3000/admin`**
2. Enter your **`ADMIN_SECRET`** (default: `dev-secret-token`)
3. The frontend calls `POST /api/admin/login`, receives a **signed JWT** (valid 8 h), and uses it for all subsequent admin API calls.

### Admin Capabilities
- **Review Queue** — view all question clusters that have exceeded the occurrence threshold
- **AI Draft** — GPT-4o generates a suggested answer for any cluster
- **Approve / Reject** — published FAQs become immediately visible on the public page
- **Analytics** — hit rate, gap topics, section distribution
- **Audit Logs** — full trail of all admin actions
- **Manual Controls** — trigger scraper sync and clustering job on demand

---

## API Reference

### Public Endpoints

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/faq` | All FAQ entries grouped by section |
| `GET` | `/api/faq/search?q=` | Semantic similarity search |
| `GET` | `/api/faq/:id` | Single FAQ entry by ID |
| `POST` | `/api/questions` | Submit a user question |
| `POST` | `/api/admin/login` | Exchange `ADMIN_SECRET` for a JWT |

### Protected Admin Endpoints (require `Authorization: Bearer <jwt>`)

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/admin/queue` | List promoted + active clusters |
| `GET` | `/api/admin/queue/:id` | Cluster detail with user variant questions |
| `POST` | `/api/admin/queue/:id/draft` | Generate AI answer draft |
| `POST` | `/api/admin/queue/:id/approve` | Approve cluster → publish FAQEntry |
| `POST` | `/api/admin/queue/:id/reject` | Reject and archive cluster |
| `GET` | `/api/admin/analytics` | Dashboard statistics |
| `GET` | `/api/admin/logs` | Last 50 audit log entries |
| `POST` | `/api/admin/sync` | Trigger live FAQ scraper |
| `POST` | `/api/admin/cluster` | Trigger question clustering job |

---

## Running Tests

```bash
cd backend
npm test
```

Test suite: **Jest 29 + Supertest + Prisma**
- 23 tests across: Embeddings, Similarity Search, Clustering Service, HTTP API
- No OpenAI key required — runs against the configured database and uses the hash fallback. It automatically cleans up database tables after each test run for test isolation.

---

## Background Jobs

Two cron jobs run automatically after server startup:

| Job | Schedule | Purpose |
|---|---|---|
| Question Clustering | Every hour (`0 * * * *`) | Groups pending user questions into semantic clusters |
| FAQ Scraper Sync | Configurable via `SCRAPE_INTERVAL_HOURS` | Fetches and syncs live FAQ entries from samagama.in |

Both jobs can also be triggered manually via the Admin Dashboard.

---

## Database

**PostgreSQL** via Prisma. Four tables:

| Table | Purpose |
|---|---|
| `faq_entries` | Live FAQ entries (scraped + admin-approved) with 1536-d embeddings |
| `user_questions` | Submitted user questions with embeddings and cluster references |
| `question_clusters` | Semantic clusters of similar questions (active → promoted → published/rejected) |
| `admin_audit_logs` | Full audit trail of all admin actions |

---

© 2026 Vicharanashala Lab for Education Design, IIT Ropar.
