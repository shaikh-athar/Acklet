-- Migration V68: Online Compiler snippets, whitelisted packages, and contact messages
CREATE TABLE IF NOT EXISTS compiler_snippets (
    id UUID PRIMARY KEY,
    short_code VARCHAR(16) NOT NULL UNIQUE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(120) NOT NULL DEFAULT 'Untitled snippet',
    language_id VARCHAR(24) NOT NULL REFERENCES compiler_languages(id),
    files_json JSONB NOT NULL,
    stdin_text TEXT NOT NULL DEFAULT '',
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    forked_from_id UUID REFERENCES compiler_snippets(id) ON DELETE SET NULL,
    view_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compiler_snippets_user_created
    ON compiler_snippets (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS compiler_packages (
    id VARCHAR(64) PRIMARY KEY,
    language_id VARCHAR(24) NOT NULL REFERENCES compiler_languages(id),
    name VARCHAR(80) NOT NULL,
    version VARCHAR(32) NOT NULL,
    description VARCHAR(240) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (language_id, name)
);

INSERT INTO compiler_packages (id, language_id, name, version, description, enabled)
VALUES
    ('py-numpy', 'python', 'numpy', '2.1.3', 'Numerical arrays, linear algebra, and math utilities', TRUE),
    ('py-pandas', 'python', 'pandas', '2.2.3', 'Data frames, CSV parsing, and tabular analysis', TRUE),
    ('py-scipy', 'python', 'scipy', '1.14.1', 'Scientific computing, stats, and optimization', TRUE),
    ('py-requests', 'python', 'requests', '2.32.3', 'HTTP client utilities (offline docs/mocking in sandbox)', TRUE),
    ('py-sympy', 'python', 'sympy', '1.13.3', 'Symbolic mathematics and equation solving', TRUE),
    ('js-lodash', 'javascript', 'lodash', '4.17.21', 'Collection, array, and object helper utilities', TRUE),
    ('js-dayjs', 'javascript', 'dayjs', '1.11.13', 'Lightweight date parsing and formatting', TRUE),
    ('js-zod', 'javascript', 'zod', '3.24.1', 'Runtime schema declaration and validation', TRUE),
    ('js-uuid', 'javascript', 'uuid', '11.0.3', 'RFC-compliant UUID generation', TRUE),
    ('java-gson', 'java', 'gson', '2.11.0', 'JSON serialization and deserialization library', TRUE),
    ('java-jackson', 'java', 'jackson-databind', '2.18.2', 'Fast JSON data-binding for Java objects', TRUE),
    ('cpp-fmt', 'cpp', 'fmt', '11.0.2', 'Modern type-safe string formatting library', TRUE),
    ('cpp-nlohmann', 'cpp', 'nlohmann-json', '3.11.3', 'Header-only JSON library for modern C++', TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS compiler_contact_messages (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(160) NOT NULL,
    subject VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    language_id VARCHAR(24),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    client_ip VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compiler_contact_created
    ON compiler_contact_messages (created_at DESC);
