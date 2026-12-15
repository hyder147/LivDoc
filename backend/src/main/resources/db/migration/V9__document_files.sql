CREATE TABLE document_files (
    document_id UUID PRIMARY KEY,
    file_name VARCHAR(300) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);
