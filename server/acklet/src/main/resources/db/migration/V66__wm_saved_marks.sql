-- Migration V66: Per-user reusable watermark library with cached fingerprints and templates
CREATE TABLE IF NOT EXISTS wm_saved_marks (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    mask_png BYTEA NOT NULL,
    template_png BYTEA NOT NULL,
    fingerprint_hash VARCHAR(64) NOT NULL,
    fingerprint_dhash VARCHAR(32) NOT NULL,
    bbox_x INTEGER NOT NULL,
    bbox_y INTEGER NOT NULL,
    bbox_w INTEGER NOT NULL,
    bbox_h INTEGER NOT NULL,
    source_w INTEGER NOT NULL,
    source_h INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wm_saved_marks_user_updated
    ON wm_saved_marks (user_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wm_saved_marks_user_fp
    ON wm_saved_marks (user_id, fingerprint_hash);
