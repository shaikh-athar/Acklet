-- Online Clipboard Ownership, Visibility, Title & Search Indexes

ALTER TABLE clipboard_shares ADD COLUMN IF NOT EXISTS owner_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE clipboard_shares ADD COLUMN IF NOT EXISTS owner_display_name VARCHAR(120);
ALTER TABLE clipboard_shares ADD COLUMN IF NOT EXISTS title VARCHAR(160);
ALTER TABLE clipboard_shares ADD COLUMN IF NOT EXISTS visibility VARCHAR(32) NOT NULL DEFAULT 'PUBLIC_CODE';

CREATE INDEX IF NOT EXISTS idx_clipboard_shares_owner_user ON clipboard_shares(owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_clipboard_shares_word_code ON clipboard_shares(word_code);
