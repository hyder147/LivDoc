CREATE TABLE IF NOT EXISTS document_versions (
    id BIGSERIAL PRIMARY KEY,
    document_id UUID NOT NULL,
    version BIGINT NOT NULL,
    title VARCHAR(255),
    content TEXT,
    language VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON document_versions (document_id, version DESC);
