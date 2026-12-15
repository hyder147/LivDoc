CREATE TABLE deployments (
    id UUID PRIMARY KEY,
    project_id UUID,
    slug VARCHAR(120) UNIQUE NOT NULL,
    html TEXT NOT NULL,
    owner_id UUID NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);
