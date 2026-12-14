-- V62__unified_multi_account_cloud.sql
-- Upgrades cloud_oauth_connections and cloud_oauth_states to unified multi-account storage
-- across Google Drive (GOOGLE), Dropbox (DROPBOX), and Microsoft OneDrive (ONEDRIVE).

ALTER TABLE cloud_oauth_connections
    ADD COLUMN IF NOT EXISTS provider_account_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS display_name        VARCHAR(255),
    ADD COLUMN IF NOT EXISTS connection_status   VARCHAR(32) NOT NULL DEFAULT 'CONNECTED',
    ADD COLUMN IF NOT EXISTS is_active           BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS scopes              TEXT;

UPDATE cloud_oauth_connections
SET provider = UPPER(TRIM(provider))
WHERE provider IS NOT NULL AND provider <> UPPER(TRIM(provider));

UPDATE cloud_oauth_connections
SET provider_account_id = COALESCE(
        NULLIF(TRIM(google_sub), ''),
        NULLIF(LOWER(TRIM(account_email)), ''),
        id::text
    )
WHERE provider_account_id IS NULL OR TRIM(provider_account_id) = '';

UPDATE cloud_oauth_connections
SET display_name = COALESCE(NULLIF(TRIM(display_name), ''), account_name)
WHERE display_name IS NULL AND account_name IS NOT NULL;

UPDATE cloud_oauth_connections c
SET is_active = TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM cloud_oauth_connections active_row
    WHERE active_row.provider = c.provider
      AND COALESCE(active_row.user_id::text, 's:' || COALESCE(active_row.session_id, ''))
        = COALESCE(c.user_id::text, 's:' || COALESCE(c.session_id, ''))
      AND active_row.is_active = TRUE
)
AND c.id = (
    SELECT candidate.id
    FROM cloud_oauth_connections candidate
    WHERE candidate.provider = c.provider
      AND COALESCE(candidate.user_id::text, 's:' || COALESCE(candidate.session_id, ''))
        = COALESCE(c.user_id::text, 's:' || COALESCE(c.session_id, ''))
    ORDER BY candidate.is_temporary DESC, candidate.updated_at DESC
    LIMIT 1
);

ALTER TABLE cloud_oauth_connections
    ALTER COLUMN provider_account_id SET NOT NULL;

DROP INDEX IF EXISTS uq_cloud_conn_user_provider_temp;
DROP INDEX IF EXISTS uq_cloud_conn_anon_session_provider_temp;
DROP INDEX IF EXISTS uq_cloud_conn_session_provider;
DROP INDEX IF EXISTS uq_cloud_conn_user_provider;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_conn_user_provider_account
    ON cloud_oauth_connections(user_id, provider, provider_account_id)
    WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_conn_anon_provider_account
    ON cloud_oauth_connections(session_id, provider, provider_account_id)
    WHERE user_id IS NULL AND session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cloud_conn_owner_provider
    ON cloud_oauth_connections(provider, user_id, session_id);

ALTER TABLE cloud_oauth_states
    ADD COLUMN IF NOT EXISTS target_account_id VARCHAR(255);
