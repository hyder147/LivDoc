CREATE TABLE project_github (
    project_id UUID PRIMARY KEY,
    repo_owner VARCHAR(200) NOT NULL,
    repo_name VARCHAR(200) NOT NULL,
    branch VARCHAR(200) NOT NULL DEFAULT 'main'
);
CREATE TABLE github_tokens (
    user_id UUID PRIMARY KEY,
    token TEXT NOT NULL
);
