# Architecture

- frontend/: React + Vite user interface.
- backend/: Java Spring Boot API and business logic.
- Database: PostgreSQL, migrations in backend/src/main/resources/db/migration/.
- docker-compose.yml: local services.
- docs/: screenshots and user-facing material.
- agent-docs/: source of truth for agents and contributors.

Flow: frontend -> backend API -> PostgreSQL/external service -> response -> frontend.
