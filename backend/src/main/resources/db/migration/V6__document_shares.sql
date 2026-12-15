CREATE TABLE IF NOT EXISTS document_shares (
    id UUID PRIMARY KEY,
    document_id UUID NOT NULL,
    token VARCHAR(64) UNIQUE NOT NULL,
    permission VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_document_shares_doc ON document_shares (document_id);
