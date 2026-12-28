-- Migration V65: Additive step-by-step feedback journey answers & optional evidence upload support
ALTER TABLE feedback
    ADD COLUMN IF NOT EXISTS rating INTEGER,
    ADD COLUMN IF NOT EXISTS step_answers TEXT,
    ADD COLUMN IF NOT EXISTS evidence_filename VARCHAR(255),
    ADD COLUMN IF NOT EXISTS evidence_content_type VARCHAR(100),
    ADD COLUMN IF NOT EXISTS evidence_size_bytes BIGINT;

CREATE TABLE IF NOT EXISTS feedback_evidence (
    id UUID PRIMARY KEY,
    ip_hash VARCHAR(64) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedback_evidence_ip_created
    ON feedback_evidence (ip_hash, created_at DESC);
