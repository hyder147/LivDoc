# LiveDoc

Real-time collaborative code editor with an AI pair programmer — Google Docs for code.

Phase 1 (done): single-user editing — Spring Boot REST API, PostgreSQL + Flyway, React + Monaco editor.
Phase 2 (next): live collaboration — rooms, presence, OT/CRDT sync, Redis pub/sub.
Phase 3: AI pair programmer. Phase 4: polish, access control, deployment.

## Tech stack

- Backend: Java 21, Spring Boot 4.0.0, Spring Data JPA, Flyway, PostgreSQL 17
- Frontend: React 19, Vite, Monaco Editor
- Database: PostgreSQL (Docker)
- Build: Maven, npm

## Prerequisites

- JDK 21 (`java -version`)
- Maven
- Node.js 18+ and npm
- Docker + Docker Compose (for the database)

## Run it

1. Copy `.env.example` to `.env` and set `DB_PASSWORD`.
2. `docker compose up -d` — starts PostgreSQL on port 5439.
3. `cd backend && mvn spring-boot:run` — API on http://localhost:8080. Flyway runs the migration and seeds the welcome document on first start.
4. `cd frontend && npm install && npm run dev` — app on http://localhost:5173.

## API

| Method | Endpoint | What it does |
|--------|----------|--------------|
| GET | /api/docs/welcome | First document (the seeded welcome doc) |
| GET | /api/docs/{id} | One document by id |
| POST | /api/docs | Create a document (201, version starts at 0) |
| PUT | /api/docs/{id} | Update content, version +1 |

## Project structure

LivDoc/
├── backend/ # Spring Boot API
│ ├── src/main/java/com/livedoc/
│ │ ├── LiveDocApplication.java
│ │ ├── Document.java # JPA entity
│ │ ├── DocumentRepository.java
│ │ └── DocumentController.java
│ └── src/main/resources/
│ ├── application.yml
│ └── db/migration/V1__init.sql
├── frontend/ # React + Vite + Monaco
│ └── src/App.jsx
└── docker-compose.yml # PostgreSQL


## Tests

Backend controller tests (no database needed):

`cd backend && mvn test`
