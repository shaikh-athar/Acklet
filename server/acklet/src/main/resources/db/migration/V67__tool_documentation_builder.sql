-- V67__tool_documentation_builder.sql
-- Modular Tool Documentation Builder: metadata enrichment, structured doc sections,
-- frozen published snapshot for draft isolation, optimistic version, and tool media assets.

ALTER TABLE tools
    ADD COLUMN IF NOT EXISTS launch_url VARCHAR(500),
    ADD COLUMN IF NOT EXISTS developer VARCHAR(150),
    ADD COLUMN IF NOT EXISTS seo_title VARCHAR(255),
    ADD COLUMN IF NOT EXISTS seo_description VARCHAR(500),
    ADD COLUMN IF NOT EXISTS doc_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS published_doc_snapshot JSONB,
    ADD COLUMN IF NOT EXISTS doc_version BIGINT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS published_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_tools_published_at ON tools(published_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS tool_doc_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tool_id UUID NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
    filename VARCHAR(255) NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    content_type VARCHAR(128) NOT NULL,
    size_bytes BIGINT NOT NULL,
    media_type VARCHAR(32) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tool_doc_media_tool_id ON tool_doc_media(tool_id);
CREATE INDEX IF NOT EXISTS idx_tool_doc_media_filename ON tool_doc_media(filename);
