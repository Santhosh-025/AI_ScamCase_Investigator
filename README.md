# AI Scam Case Investigator

[![CI](https://github.com/Santhosh-025/AI_ScamCase_Investigator/actions/workflows/ci.yml/badge.svg)](https://github.com/Santhosh-025/AI_ScamCase_Investigator/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6)
![Next.js](https://img.shields.io/badge/Next.js-15-000000)
![Express](https://img.shields.io/badge/Express-Node.js%2020%2B-339933)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-336791)
![License: MIT](https://img.shields.io/badge/License-MIT-green)

**An end-to-end multimodal AI investigation workspace for analyzing suspicious messages, screenshots, emails, URLs, PDF invoices, and UPI payment requests in one place.**

---

## Table of Contents

- [Why This Exists (Real-World Example)](#why-this-exists-real-world-example)
- [Core Capabilities](#core-capabilities)
- [Architecture & AI Pipeline](#architecture--ai-pipeline)
- [Tech Stack](#tech-stack)
- [Database Schema (`pgvector`)](#database-schema-pgvector)
- [Quick Start (Local Development)](#quick-start-local-development)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Testing & Verification](#testing--verification)
- [Docker & Production Deployment](#docker--production-deployment)
- [Security Design](#security-design)
- [Project Structure](#project-structure)
- [License](#license)

---

## Why This Exists (Real-World Example)

Modern scams rarely live in a single message. For example, a family member receives a WhatsApp alert claiming to be **"Amazon Priority Support"** about an unauthorized ₹89,900 order, followed by:
1. A lookalike link (`amaz0n-verify-pay.xyz/refund-hold`)
2. A PDF invoice showing a different amount (₹94,500) and non-official billing domain
3. A ₹4,999 UPI "verification fee" pointing to a personal handle (`ramesh.kumar8421@okaxis`)

**AI Scam Case Investigator** collects all of these artifacts into one isolated case, orders them chronologically, inspects domains and UPI handles with real forensic tools, cross-references claims using `pgvector`, and explains **why** each signal is suspicious in plain, practical language.

---

## Core Capabilities

- **Case Management:** Create, filter, update status (`open`, `investigating`, `high_risk`, `resolved`), archive, and delete isolated investigation cases.
- **Multi-Format Evidence Intake:**
  - Drag-and-drop **PNG, JPG, WebP screenshots**, **PDF invoices**, and **TXT logs** (local disk in dev, S3-compatible storage in production).
  - Quick-add **pasted chat/SMS**, **emails**, **URLs**, and **`upi://pay` payment requests**.
- **Multimodal Extraction & `pgvector` Embeddings:**
  - Reads text from screenshots and documents using OpenAI (`gpt-4o`) or Google Gemini (`gemini-3.5-flash-lite`).
  - Extracts structured entities (names, claimed brands, phone numbers, emails, UPI IDs, amounts, dates, URLs, and claims) validated with **Zod**.
  - Generates `1536`-dimensional embeddings stored in PostgreSQL `pgvector` with an HNSW cosine similarity index.
- **Chronological Evidence Timeline:** Organizes all evidence by extracted event timestamp (or upload time) with entity chips, signal badges, and semantic vector search.
- **Agentic AI Router & Forensic Tool Calling:**
  - **Route 1 (`direct_analysis`):** Handles self-contained text without external entities.
  - **Route 2 (`tool_augmented`):** Automatically invokes domain/URL inspection (DNS, TLS certificate, RDAP domain age, HTTP redirects, homoglyph/Levenshtein brand typosquatting), UPI handle analysis, optional web reputation checks, and `pgvector` cross-referencing.
- **Contradiction Detection, Next Steps & Export:**
  - Assigns an **Overall Risk Score (0–100)** and **Verdict** (`safe`, `suspicious`, `likely_scam`).
  - Generates an executive summary, plain-language *why* explanations, and an interactive verification checklist.
  - Exports complete case reports as **PDF**, **JSON**, and **Markdown**.

---

## Architecture & AI Pipeline

```mermaid
flowchart LR
    UI["Next.js 15 Workspace (web/)"] -->|"REST API + JWT/Cookie"| API["Express API (server/)"]
    API -->|"Evidence Intake"| EXT["Multimodal Extractor + Regex Guardrails"]
    EXT -->|"1536-dim Vector"| PG[("PostgreSQL 16 + pgvector")]
    API -->|"Run Investigation"| RTR{"AI Router"}
    RTR -->|"Route 1: Self-contained"| SYN["Structured Zod Synthesis"]
    RTR -->|"Route 2: URLs / UPI / Brands"| TLS["Forensic Tools: DNS / TLS / RDAP / Typosquatting / UPI / Vector Search"]
    TLS --> CON["Cross-Evidence Contradiction Detector"]
    CON --> SYN
    SYN --> PG
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript (`strict`), Tailwind CSS, Zod, Lucide Icons |
| **Backend** | Node.js 20+, Express, TypeScript (`strict`), Drizzle ORM, `pg`, Zod, Multer, PDFKit, `pdf-parse` |
| **Database** | PostgreSQL 16 + `pgvector` (`vector(1536)` + HNSW index) |
| **AI / LLM** | Google Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001`) & OpenAI (`gpt-4o` + `text-embedding-3-small`) |
| **Auth & Security** | JWT + HttpOnly cookies, `bcryptjs`, Helmet, CORS, rate limiting, magic-byte upload validation, SSRF IP guard |
| **Testing & CI** | Vitest, Supertest, GitHub Actions |
| **Deployment** | Docker & Docker Compose, Vercel (`web/`), Railway / Render / Fly.io (`server/`) |

---

## Database Schema (`pgvector`)

Defined in [`001_init.sql`](server/src/db/migrations/001_init.sql) and [`schema.ts`](server/src/db/schema.ts):

| Table | Purpose |
| --- | --- |
| `users` | Investigator accounts (`id`, `email`, `password_hash`, `name`, `created_at`) |
| `cases` | Isolated cases, status, `risk_score`, `verdict`, `summary`, `next_steps_json`, `is_archived` |
| `evidence_items` | Raw/extracted text, `file_url`, `extracted_entities_json`, `event_timestamp`, `embedding vector(1536)` |
| `suspicious_signals` | Flagged contradictions & risks (`severity`, `category`, `title`, `explanation`, `evidence_ids_json`) |
| `url_checks` | DNS, TLS, RDAP domain age, redirect chain, and lookalike findings per URL |
| `analysis_runs` | Audit log of AI routing decisions (`direct_analysis` vs `tool_augmented`), tool calls, and errors |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js** `>= 20` and **npm** `>= 10`
- **Docker Desktop** (for `pgvector/pgvector:pg16`)
- An **OpenAI** (`OPENAI_API_KEY`) or **Google Gemini** (`GEMINI_API_KEY`) API key

### 1. Clone & Configure Environment
```bash
git clone https://github.com/Santhosh-025/AI_ScamCase_Investigator.git
cd AI_ScamCase_Investigator
cp .env.example .env
```
Edit `.env` and add your API key:
- For **Gemini**: set `AI_PROVIDER=gemini` and `GEMINI_API_KEY=<your-key>`
- For **OpenAI**: set `AI_PROVIDER=openai` and `OPENAI_API_KEY=<your-key>`

### 2. Install, Start Database, Migrate & Seed Demo Case
```bash
npm install
npm run build:shared
docker compose up -d postgres
npm run db:migrate
npm run db:seed
```
The seed script creates a ready-to-demo investigator account and a realistic multi-evidence Amazon scam case:
- **Demo Email:** `investigator@scamguard.local`
- **Demo Password:** `ScamGuard!2026`

### 3. Start Backend & Frontend
```bash
# Terminal 1 — Backend API (http://localhost:4000)
npm run dev:server

# Terminal 2 — Next.js Frontend (http://localhost:3000)
npm run dev:web
```
Open **`http://localhost:3000`** in your browser and click **"Fill Seeded Demo Credentials"**.

---

## Environment Variables

See [`.env.example`](.env.example) for the complete template.

| Variable | Default / Example | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | Express API port |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed frontend origin(s) |
| `DATABASE_URL` | `postgresql://scamguard:...@localhost:5432/scam_investigator` | PostgreSQL + `pgvector` connection string |
| `JWT_SECRET` | *(required in prod)* | Secret used to sign session JWTs |
| `AI_PROVIDER` | `openai` \| `gemini` | Active LLM and embeddings provider |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | `gpt-4o` | OpenAI multimodal model & embeddings (`text-embedding-3-small`) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini multimodal model & embeddings (`gemini-embedding-001`) |
| `GOOGLE_SAFE_BROWSING_API_KEY` | *(optional)* | Enables Google Safe Browsing v4 URL threat lookup |
| `SERPER_API_KEY` | *(optional)* | Enables live web reputation search in tool calling |
| `STORAGE_DRIVER` | `local` \| `s3` | File upload backend (`LOCAL_UPLOAD_DIR` or `S3_*` credentials) |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api` | Backend base URL used by Next.js |

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Database & AI configuration health check |
| `POST` | `/api/auth/register` | Register a new investigator account |
| `POST` | `/api/auth/login` | Sign in and receive JWT + HttpOnly cookie |
| `POST` | `/api/auth/logout` | Clear session cookie |
| `GET` | `/api/auth/me` | Fetch authenticated user profile |
| `GET` | `/api/cases` | List user cases (`?includeArchived=true` optional) |
| `POST` | `/api/cases` | Create a new investigation case |
| `GET` | `/api/cases/:id` | Get full case details, timeline, signals, URL checks & runs |
| `PATCH` | `/api/cases/:id` | Update title, description, status, or archive state |
| `DELETE` | `/api/cases/:id` | Permanently delete a case |
| `POST` | `/api/cases/:id/evidence` | Add pasted chat, email, URL, invoice text, or UPI evidence |
| `POST` | `/api/cases/:id/evidence/upload` | Upload screenshot (`PNG`/`JPG`/`WebP`), `PDF`, or `TXT` |
| `DELETE` | `/api/cases/:id/evidence/:evidenceId` | Remove an evidence item |
| `POST` | `/api/cases/:id/investigate` | Run AI router, verification tools, contradictions & synthesis |
| `POST` | `/api/cases/:id/url-check` | Inspect a single URL with DNS/TLS/RDAP/lookalike checks |
| `POST` | `/api/cases/:id/evidence/search` | Semantic `pgvector` cosine similarity search within a case |
| `GET` | `/api/cases/:id/export?format=pdf\|json\|markdown` | Download full investigation report |

---

## Testing & Verification

```bash
npm run typecheck   # Strict TypeScript check across @scamcase/shared, server, and web
npm test            # Vitest unit & Supertest API integration tests (4 files, 16 tests)
npm run build       # Production build for shared, server, and Next.js web
```

---

## Docker & Production Deployment

### Full-Stack Docker Compose
```bash
docker compose up --build
```
- **Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:4000/api/health`
- **PostgreSQL (`pgvector`):** `localhost:5432`

### Cloud Deployment
- **Frontend (Vercel):** Connect the repository with **Root Directory** set to `web` ([`web/vercel.json`](web/vercel.json)) and configure `NEXT_PUBLIC_API_URL=https://<your-backend-domain>/api`.
- **Backend + PostgreSQL (`pgvector`):** Ready-to-use manifests are included for **Railway** ([`railway.toml`](railway.toml)), **Render** ([`render.yaml`](render.yaml)), and **Fly.io** ([`fly.toml`](fly.toml)) via [`Dockerfile`](Dockerfile). Set `PG_SSL=true`, `COOKIE_SECURE=true`, `CORS_ORIGIN`, `JWT_SECRET`, and your AI API key.

---

## Security Design

- **Authentication:** `bcryptjs` password hashing (cost 12) with JWT + `HttpOnly` cookie session validation.
- **Upload Hardening:** Strict MIME allowlist, size limits (`MAX_UPLOAD_SIZE_MB`), sanitized paths, and magic-byte signature verification.
- **SSRF Protection:** Domain inspector explicitly blocks loopback, RFC1918 private, link-local, and cloud metadata IP ranges before outbound probes.
- **Input & Abuse Controls:** Zod validation on all request payloads/params, Helmet headers, strict CORS allowlist, and tiered rate limiters for auth, uploads, and AI runs.

---

## Project Structure

```text
AI_ScamCase_Investigator/
├── .github/workflows/ci.yml        # GitHub Actions CI (typecheck, test, build)
├── packages/shared/                # Shared Zod schemas, DTOs, brand & TLD registries
├── server/                         # Express API, Drizzle + pgvector, AI pipeline, tools, PDF export
├── web/                            # Next.js 15 App Router workspace & components
├── Dockerfile                      # Production backend container
├── docker-compose.yml              # Local/self-hosted pgvector + server + web stack
├── railway.toml / render.yaml / fly.toml
└── .env.example
```

---

## License

Licensed under the [MIT License](LICENSE).
