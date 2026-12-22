# AI Scam Case Investigator

[![CI](https://github.com/Santhosh-025/AI_ScamCase_Investigator/actions/workflows/ci.yml/badge.svg)](https://github.com/Santhosh-025/AI_ScamCase_Investigator/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue)
![Next.js](https://img.shields.io/badge/Next.js-15-black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-336791)
![License: MIT](https://img.shields.io/badge/License-MIT-green)

A full-stack fraud-forensics and scam investigation workspace where users analyze suspicious messages, screenshots, emails, URLs, PDF invoices, and UPI payment requests in one place—powered by **Multimodal AI (OpenAI / Gemini)**, **PostgreSQL + `pgvector`**, **agentic tool-calling routing**, and **real DNS/TLS/RDAP domain forensics**.

---

## Why This Project Exists

Online scams rarely happen in a single message—they span WhatsApp alerts, lookalike domains (`amaz0n-verify-pay.xyz`), doctored invoices, and personal UPI payment links pretending to be customer support. **AI Scam Case Investigator** brings all evidence into one timeline, cross-references claims using `pgvector`, verifies technical domain/payment signals with real tools, and explains *why* something is suspicious in plain, practical language.

---

## Key Features

- **Case Management:** Create, filter, update status (`open`, `investigating`, `high_risk`, `resolved`), archive, and delete isolated investigation workspaces.
- **Multi-Format Evidence Intake:** Upload PNG/JPG/WebP screenshots, PDF invoices, and TXT logs (with magic-byte validation and local/S3 storage abstraction), or paste chat/email text, URLs, and `upi://pay` links.
- **Multimodal Entity Extraction & `pgvector` Embeddings:** Extracts names, claimed brands, phone numbers, emails, UPI VPAs, monetary amounts, dates, URLs, and claims into Zod-validated JSON and stores `vector(1536)` embeddings with an HNSW index.
- **Chronological Evidence Timeline:** Orders case evidence chronologically with entity chips, flagged-signal counters, and semantic `pgvector` similarity search.
- **Agentic AI Router & Forensic Tool Calling:**
  - **Route 1 (`direct_analysis`):** Self-contained text without external entities.
  - **Route 2 (`tool_augmented`):** Invokes live DNS/MX/TLS certificate checks, RDAP domain-age lookup, homoglyph/Levenshtein brand typosquatting detection, UPI handle classification, optional Safe Browsing/web reputation lookup, and `pgvector` semantic cross-referencing.
- **Contradiction Detection & Export:** Flags cross-evidence contradictions (e.g., mismatched invoice totals/dates, lookalike domains, personal UPI handles masquerading as brands) and exports complete reports as **PDF**, **JSON**, and **Markdown**.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript (`strict`), Tailwind CSS, Zod, Lucide Icons |
| **Backend** | Node.js, Express, TypeScript (`strict`), Drizzle ORM, `pg`, Zod, Multer, PDFKit, `pdf-parse` |
| **Database** | PostgreSQL 16 + `pgvector` (`vector(1536)` + HNSW cosine index) |
| **AI / LLM** | Google Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001`) & OpenAI (`gpt-4o` + `text-embedding-3-small`) |
| **Auth & Security** | JWT + HttpOnly cookies, `bcryptjs`, Helmet, CORS, rate limiting, SSRF private-IP blocking |
| **Testing & CI** | Vitest, Supertest, GitHub Actions |
| **Deployment** | Docker & Docker Compose, Vercel (`web/`), Railway / Render / Fly.io (`server/`) |

---

## Architecture Overview

```text
Next.js Workspace (web/)
   ├── 1. Evidence Intake & List (Drag-and-drop files + quick-add chat/URL/UPI)
   ├── 2. Chronological Evidence Timeline (Entity chips + pgvector semantic search)
   └── 3. AI Investigation Report (Verdict, URL cards, Signals, Next Steps, PDF/JSON/MD Export)
           │
           ▼  REST API (/api/*)
Express API (server/)
   ├── Auth & Security (JWT, bcryptjs, Zod validation, rate limits, magic-byte check)
   ├── Storage Abstraction (Local disk in dev / S3 in prod)
   ├── AI Pipeline (Multimodal Extract → pgvector Embed → Explicit Router → Tools → Contradictions → Synthesis)
   └── Verification Tools (DNS, TLS, RDAP Age, Brand Typosquatting, UPI Analyzer, Safe Browsing)
           │
           ▼
PostgreSQL 16 + pgvector
```

---

## Local Development Setup

### Prerequisites
- Node.js `>= 20` and npm `>= 10`
- Docker Desktop (for `pgvector/pgvector:pg16`)
- An **OpenAI** (`OPENAI_API_KEY`) or **Google Gemini** (`GEMINI_API_KEY`) API key

### 1. Clone & Configure Environment
```bash
git clone https://github.com/Santhosh-025/AI_ScamCase_Investigator.git
cd AI_ScamCase_Investigator
cp .env.example .env
```
Edit `.env` and add either `OPENAI_API_KEY` (with `AI_PROVIDER=openai`) or `GEMINI_API_KEY` (with `AI_PROVIDER=gemini`).

### 2. Install Dependencies, Start Database & Seed Demo Case
```bash
npm install
npm run build:shared
docker compose up -d postgres
npm run db:migrate
npm run db:seed
```
The seed script creates a demo investigator (`investigator@scamguard.local` / `ScamGuard!2026`) and a realistic multi-evidence Amazon WhatsApp + Fraudulent Invoice + Lookalike Domain + UPI scam case.

### 3. Run Backend & Frontend
```bash
# Terminal 1: Backend API (http://localhost:4000)
npm run dev:server

# Terminal 2: Next.js Frontend (http://localhost:3000)
npm run dev:web
```
Open **`http://localhost:3000`** in your browser.

---

## API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Database & AI configuration health check |
| `POST` | `/api/auth/register` / `/login` / `/logout` | Account registration & JWT/cookie auth |
| `GET` / `POST` | `/api/cases` | List or create investigation cases |
| `GET` / `PATCH` / `DELETE` | `/api/cases/:id` | Get full case workspace, update status/archive, or delete |
| `POST` | `/api/cases/:id/evidence` | Add pasted chat, email, URL, invoice text, or UPI evidence |
| `POST` | `/api/cases/:id/evidence/upload` | Upload screenshot (PNG/JPG/WebP), PDF, or TXT evidence |
| `POST` | `/api/cases/:id/investigate` | Run AI router, verification tools, contradictions & synthesis |
| `POST` | `/api/cases/:id/url-check` | Run standalone DNS/TLS/RDAP/typosquatting URL check |
| `POST` | `/api/cases/:id/evidence/search` | Semantic `pgvector` similarity search inside a case |
| `GET` | `/api/cases/:id/export?format=pdf\|json\|markdown` | Export full case investigation report |

---

## Verification & Testing

```bash
npm run typecheck   # Strict TypeScript check across shared, server, and web
npm test            # Vitest unit & Supertest API integration tests
npm run build       # Production build across all workspaces
```

---

## Docker Full-Stack Run

```bash
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/api/health`

---

## Production Deployment

- **Frontend (Vercel):** Import the repo with **Root Directory** set to `web` ([`web/vercel.json`](web/vercel.json)) and configure `NEXT_PUBLIC_API_URL=https://<your-backend-domain>/api`.
- **Backend + PostgreSQL `pgvector` (Railway / Render / Fly.io):** Deployment configs are included in [`railway.toml`](railway.toml), [`render.yaml`](render.yaml), [`fly.toml`](fly.toml), and [`Dockerfile`](Dockerfile).

---

## License

[MIT](LICENSE)
