CREATE TABLE projects (
    id UUID PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    owner_id UUID NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);
ALTER TABLE documents ADD COLUMN project_id UUID;
ALTER TABLE documents ADD COLUMN file_path VARCHAR(500);
CREATE INDEX idx_documents_project ON documents(project_id);
