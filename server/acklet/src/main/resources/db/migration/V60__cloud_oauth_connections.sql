-- V60__cloud_oauth_connections.sql
-- Persistent encrypted OAuth tokens and PKCE state for cloud storage integrations (Dropbox, etc.).
-- Supports both anonymous sessions (session_id) and signed-in accounts (user_id).

CREATE TABLE IF NOT EXISTS cloud_oauth_connections (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id              VARCHAR(128),
    user_id                 UUID REFERENCES users(id) ON DELETE CASCADE,
    provider                VARCHAR(32) NOT NULL,
    encrypted_access_token  TEXT NOT NULL,
    encrypted_refresh_token TEXT,
    access_expires_at       TIMESTAMP WITH TIME ZONE,
    session_expires_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    account_name            VARCHAR(255),
    account_email           VARCHAR(255),
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_conn_session_provider
    ON cloud_oauth_connections(session_id, provider)
    WHERE session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_conn_user_provider
    ON cloud_oauth_connections(user_id, provider)
    WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cloud_conn_session_expires
    ON cloud_oauth_connections(session_expires_at);

CREATE TABLE IF NOT EXISTS cloud_oauth_states (
    state_token VARCHAR(128) PRIMARY KEY,
    session_id  VARCHAR(128) NOT NULL,
    user_id     UUID,
    provider    VARCHAR(32) NOT NULL,
    code_verifier VARCHAR(128) NOT NULL,
    origin_hint VARCHAR(255),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at  TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_oauth_states_expires
    ON cloud_oauth_states(expires_at);
