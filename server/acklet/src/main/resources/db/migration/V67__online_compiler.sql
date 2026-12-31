-- Migration V67: Online Compiler languages & sandboxed execution records
CREATE TABLE IF NOT EXISTS compiler_languages (
    id VARCHAR(24) PRIMARY KEY,
    name VARCHAR(40) NOT NULL,
    judge0_language_id INTEGER,
    version VARCHAR(32) NOT NULL,
    extension VARCHAR(16) NOT NULL,
    default_filename VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO compiler_languages (id, name, judge0_language_id, version, extension, default_filename, status, sort_order)
VALUES
    ('python', 'Python', 71, '3.12', 'py', 'main.py', 'active', 1),
    ('javascript', 'JavaScript', 63, 'Node 20', 'js', 'main.js', 'active', 2),
    ('java', 'Java', 62, '21', 'java', 'Main.java', 'active', 3),
    ('c', 'C', 50, 'GCC 13', 'c', 'main.c', 'active', 4),
    ('cpp', 'C++', 54, 'G++ 13', 'cpp', 'main.cpp', 'active', 5),
    ('typescript', 'TypeScript', 74, '5.x', 'ts', 'main.ts', 'coming_soon', 6),
    ('go', 'Go', 60, '1.22', 'go', 'main.go', 'coming_soon', 7),
    ('rust', 'Rust', 73, '1.78', 'rs', 'main.rs', 'coming_soon', 8),
    ('kotlin', 'Kotlin', 78, '2.0', 'kt', 'Main.kt', 'coming_soon', 9),
    ('r', 'R', 80, '4.4', 'R', 'main.R', 'coming_soon', 10),
    ('sql', 'SQL', 82, 'SQLite 3', 'sql', 'query.sql', 'coming_soon', 11),
    ('html', 'HTML', NULL, '5', 'html', 'index.html', 'coming_soon', 12)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS compiler_executions (
    id UUID PRIMARY KEY,
    language_id VARCHAR(24) NOT NULL REFERENCES compiler_languages(id),
    filename VARCHAR(120) NOT NULL,
    code TEXT NOT NULL,
    stdin_text TEXT NOT NULL DEFAULT '',
    status VARCHAR(24) NOT NULL,
    stdout TEXT NOT NULL DEFAULT '',
    stderr TEXT NOT NULL DEFAULT '',
    compile_output TEXT NOT NULL DEFAULT '',
    exit_code INTEGER,
    error_line INTEGER,
    runtime_ms INTEGER,
    memory_kb INTEGER,
    trace_json JSONB,
    client_ip VARCHAR(64),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_compiler_executions_status_created
    ON compiler_executions (status, created_at DESC);
