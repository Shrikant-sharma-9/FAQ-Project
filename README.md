# Smart FAQ Platform

An automated, community-driven knowledge base web application that synchronizes with the live Vicharanashala Internship FAQ at [samagama.in/internship/faq](https://samagama.in/internship/faq), capturing, grouping, and promoting user queries into a live administrative dashboard queue for moderation and AI-drafted answers.

---

## ⚡ Quick Start: Running the Project

Follow these steps to spin up the local development environment on your machine.

### 1. Prerequisites
- **Node.js**: `v18` or higher (tested on `v22.14.0`)
- **Python**: `v3.10` or higher (tested on `v3.12.7`)

### 2. Backend Setup (FastAPI)
Open a terminal at the root directory:

1. **Verify Python environment**:
   Make sure the virtual environment (`venv`) is present. If it was removed, re-create it:
   ```bash
   python -m venv venv
   ```
2. **Install dependencies**:
   ```bash
   .\venv\Scripts\pip install -r backend/requirements.txt
   ```
3. **Run Database Seeder (Scraper)**:
   This fetches the 139+ live FAQ entries from `samagama.in` and populates your local SQLite `faq.db`:
   ```bash
   .\venv\Scripts\python.exe backend/app/seed.py
   ```
4. **Start the API Server**:
   ```bash
   # Set PYTHONPATH to root and start uvicorn
   $env:PYTHONPATH="."
   .\venv\Scripts\python.exe backend/app/main.py
   ```
   The backend API will run at **`http://localhost:8000`**. You can view Swagger documentation at `http://localhost:8000/docs`.

---

### 3. Frontend Setup (Next.js & Tailwind v3)
Open a second terminal at the root directory:

1. **Navigate to the frontend directory**:
   ```bash
   cd frontend
   ```
2. **Install npm packages**:
   ```bash
   npm install
   ```
3. **Run the Next.js development server**:
   ```bash
   npm run dev
   ```
   The user interface will run at **`http://localhost:3000`**.

---

## 🔑 Admin Moderation Access
To access the Admin Moderator dashboard:
1. Navigate to **`http://localhost:3000/admin`**.
2. Enter the development Access Token: **`dev-secret-token`**.

Within the dashboard, you can review unresolved user questions, edit and trigger **AI-suggested Markdown answers**, choose categories, approve/reject entries, view sync logs, and inspect the admin action audit trails.

---

## ⚙️ Environment Configuration (`backend/.env`)

The application automatically reads configuration parameters from `backend/.env`.

| Variable | Default Value | Description |
|---|---|---|
| `DATABASE_URL` | `sqlite:///faq.db` | Connection string. If using Postgres, use `postgresql://user:pass@host/db`. |
| `OPENAI_API_KEY` | *(blank)* | Required for production embeddings and drafting. If blank, local fallbacks are active. |
| `CLUSTER_THRESHOLD` | `5` | Occurrence count of similar questions needed before review queue promotion. |
| `SIMILARITY_MATCH_THRESHOLD` | `0.82` | Cosine similarity score above which a search query returns an instant direct match. |
| `SCRAPE_INTERVAL_HOURS` | `24` | Rate at which background scraper sync runs. |
| `SAMAGAMA_FAQ_URL` | `https://samagama.in/internship/faq` | Scraper source URL. |
| `ADMIN_SECRET` | `dev-secret-token` | Moderation console login credential. |

---

## 🗄️ Database Architecture: Dev Fallback vs Production

> [!WARNING]
> The database implementation utilizes a **dual-driver model** designed for seamless portability:
> 
> - **SQLite Local Fallback (Default - Dev Only)**: Saves FAQ records to `faq.db` and maps vector embeddings as JSON strings. It calculates cosine similarity using highly optimized in-memory NumPy vector computations. *This runs completely offline and requires zero external database installation.*
> - **PostgreSQL + pgvector (Production)**: When `DATABASE_URL` starts with `postgres` or `postgresql`, the application uses the PostgreSQL database dialect, enables the `pgvector` extension, and queries embeddings natively using the `<=>` cosine distance SQL operator. 
> 
> *Ensure you configure a PostgreSQL instance with `pgvector` enabled when deploying to production or staging traffic.*

---

## 🧪 Running Unit Tests
Execute the Pytest backend test suite covering similarity logic, database queries, and clustering:
```bash
$env:PYTHONPATH="."
.\venv\Scripts\pytest backend/tests
```
