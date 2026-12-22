-- Migration 001: Initial schema for AI Scam Case Investigator with pgvector

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

-- 2. Investigation Cases table
CREATE TABLE IF NOT EXISTS cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status VARCHAR(32) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'investigating', 'high_risk', 'resolved')),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  risk_score INTEGER CHECK (risk_score IS NULL OR (risk_score >= 0 AND risk_score <= 100)),
  verdict VARCHAR(32) NOT NULL DEFAULT 'pending'
    CHECK (verdict IN ('pending', 'safe', 'suspicious', 'likely_scam')),
  summary TEXT,
  next_steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cases_user_id ON cases (user_id, is_archived, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_status ON cases (status);

-- 3. Evidence Items table (with 1536-dim pgvector embedding)
CREATE TABLE IF NOT EXISTS evidence_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  type VARCHAR(32) NOT NULL
    CHECK (type IN ('screenshot', 'email', 'chat', 'url', 'invoice', 'upi')),
  raw_content TEXT,
  file_url TEXT,
  extracted_text TEXT,
  extracted_entities_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  event_timestamp TIMESTAMPTZ,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_case_timeline
  ON evidence_items (case_id, COALESCE(event_timestamp, created_at) ASC);
CREATE INDEX IF NOT EXISTS idx_evidence_type ON evidence_items (case_id, type);
CREATE INDEX IF NOT EXISTS idx_evidence_embedding_hnsw
  ON evidence_items USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- 4. Suspicious Signals table
CREATE TABLE IF NOT EXISTS suspicious_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  severity VARCHAR(16) NOT NULL
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  category VARCHAR(80) NOT NULL,
  title VARCHAR(200) NOT NULL,
  explanation TEXT NOT NULL,
  evidence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_signals_case_id ON suspicious_signals (case_id, severity);

-- 5. URL & Domain Checks table
CREATE TABLE IF NOT EXISTS url_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  evidence_id UUID REFERENCES evidence_items(id) ON DELETE SET NULL,
  url TEXT NOT NULL,
  domain VARCHAR(255) NOT NULL,
  is_suspicious BOOLEAN NOT NULL DEFAULT FALSE,
  findings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_url_checks_case_id ON url_checks (case_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_url_checks_domain ON url_checks (domain);

-- 6. AI Analysis Runs table
CREATE TABLE IF NOT EXISTS analysis_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  status VARCHAR(24) NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed')),
  routing_decision VARCHAR(32)
    CHECK (routing_decision IS NULL OR routing_decision IN ('direct_analysis', 'tool_augmented')),
  tool_calls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_analysis_runs_case_id ON analysis_runs (case_id, created_at DESC);
