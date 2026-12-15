CREATE TABLE document_comments (
    id UUID PRIMARY KEY,
    document_id UUID NOT NULL,
    line_number INT NOT NULL,
    author_name VARCHAR(100) NOT NULL,
    text TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_comments_document ON document_comments(document_id, created_at);
