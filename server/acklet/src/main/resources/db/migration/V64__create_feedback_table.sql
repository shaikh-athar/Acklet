-- Migration V64: Privacy-preserving scoped feedback table (tool and app scopes)
CREATE TABLE IF NOT EXISTS feedback (
    id UUID PRIMARY KEY,
    scope VARCHAR(16) NOT NULL,
    tool_id VARCHAR(100),
    tool_version VARCHAR(32),
    type VARCHAR(64) NOT NULL,
    message TEXT,
    email VARCHAR(255),
    page_path VARCHAR(500),
    locale VARCHAR(32) NOT NULL,
    theme VARCHAR(16) NOT NULL,
    quick_rating VARCHAR(8),
    error_code VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    user_agent_family VARCHAR(64) NOT NULL,
    ip_hash VARCHAR(64) NOT NULL,
    CONSTRAINT chk_feedback_scope CHECK (scope IN ('tool', 'app')),
    CONSTRAINT chk_feedback_quick_rating CHECK (quick_rating IS NULL OR quick_rating IN ('up', 'down')),
    CONSTRAINT chk_feedback_tool_scope CHECK (
        (scope = 'tool' AND tool_id IS NOT NULL)
        OR (scope = 'app' AND tool_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_feedback_ip_hash_created_at
    ON feedback (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_quick_rating_rate
    ON feedback (ip_hash, tool_id, created_at DESC)
    WHERE quick_rating IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_feedback_scope_tool_created
    ON feedback (scope, tool_id, created_at DESC);
