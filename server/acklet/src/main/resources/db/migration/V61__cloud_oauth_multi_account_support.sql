-- V61__cloud_oauth_multi_account_support.sql
-- Adds multi-account metadata (google_sub, avatar_url) and separate temporary-session support
-- so users can switch Google Drive accounts temporarily without overwriting their primary link.

ALTER TABLE cloud_oauth_connections
    ADD COLUMN IF NOT EXISTS google_sub VARCHAR(128),
    ADD COLUMN IF NOT EXISTS avatar_url TEXT,
    ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT FALSE;

DROP INDEX IF EXISTS uq_cloud_conn_session_provider;
DROP INDEX IF EXISTS uq_cloud_conn_user_provider;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_conn_user_provider_temp
    ON cloud_oauth_connections(user_id, provider, is_temporary)
    WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_conn_anon_session_provider_temp
    ON cloud_oauth_connections(session_id, provider, is_temporary)
    WHERE user_id IS NULL AND session_id IS NOT NULL;

ALTER TABLE cloud_oauth_states
    ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT FALSE;
