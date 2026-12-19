# LiveDoc

**Google Docs for code, self-hosted.** A real-time collaborative code
editor with a local AI pair programmer: several people type in the same
document at once, see each other's cursors, run the code in a sandbox,
and ask an AI that runs on your own machine — no code leaves the box.

## Screenshots

### Editor + AI Pair Programmer
![LiveDoc editor with AI Pair Programmer panel](docs/screenshots/editor-ai-panel.jpg)

### Run code in the sandbox
![Running Java code with output panel](docs/screenshots/run-output.jpg)

### Integrated terminal
![LiveDoc integrated sandbox terminal](docs/screenshots/terminal.jpg)

### AI code review
![AI code review findings](docs/screenshots/ai-review.jpg)

### Room chat
![LiveDoc room chat](docs/screenshots/chat.jpg)

### Line comments
![LiveDoc line comments](docs/screenshots/comments.jpg)

### Version history
![LiveDoc version history with diff and restore](docs/screenshots/history.jpg)

### Live preview + Deploy
![LiveDoc live HTML preview](docs/screenshots/live-preview.jpg)

### Share links (view-only / edit)
![LiveDoc share link options](docs/screenshots/share.jpg)

### Projects and file tree
![LiveDoc projects sidebar](docs/screenshots/projects.jpg)

### GitHub import and push
![LiveDoc GitHub import form](docs/screenshots/github-import.jpg)

### AI image editor
![LiveDoc AI brush image editor](docs/screenshots/image-editor.jpg)

## What it does

### Live collaboration
- Character-level sync with **Yjs (CRDT)** over a raw WebSocket —
  type in one window, it appears in the other, no refresh, no conflicts
- Per-document rooms, presence list, and live remote cursors with
  name flags (Monaco decorations)
- Updates persist to PostgreSQL and replay to late joiners;
  auto-reconnect with catch-up, so offline typing merges back in
- Room chat and line comments that jump to the commented line
- Share links with **view-only or edit** permission — view-only
  typing is dropped on the server, not just hidden in the UI

### AI pair programmer (local)
- Runs on **Ollama** (`qwen2.5-coder:3b`) — private, free, offline
- Explain / Find bugs on the selection or the whole document,
  streamed token by token; insert the answer straight into the
  document so collaborators see it too
- **AI code review** with findings that jump to the exact line
- Ghost-text autocomplete (fill-in-the-middle) with a top-bar toggle
- 15-language selector for explanations

### A real workspace, not just an editor
- Accounts with JWT login and document ownership; document list,
  shareable `?doc=` links, language saved per document
- Multi-file **projects**: file tree by path, tabs, language from
  file extension; import files/folders, export/download
- Version history with snapshots, a Monaco **diff view**, and restore
- **Run code** (Java / Python / JavaScript) in a throwaway Docker
  sandbox — no internet, time-limited — plus an integrated terminal
  drawer (xterm.js) with the project files copied in
- Live preview for HTML/CSS/JS projects and a **Deploy** button that
  publishes to a public `/p/{slug}` page; redeploy updates the same slug
- **GitHub sync**: import a repo as a project, commit and push back
  through the Git Data API
- PDF import (text extraction, OCR fallback for scans), split view
  with the original pages, and overlay text editing on the original PDF
- Experimental image editor: brush a region, describe the change,
  only the brushed pixels are replaced
- Responsive layout down to phone width

## Tech stack

| Layer | Choice |
|---|---|
| Backend | Java 21, Spring Boot 4, Spring WebSocket, Spring Data JPA |
| Sync | Yjs + y-monaco (CRDT), binary updates relayed and stored per room |
| Database | PostgreSQL 17, Flyway migrations |
| Frontend | React 19, Vite, Monaco Editor |
| AI | Ollama locally (`qwen2.5-coder:3b`), streamed from the backend |
| Sandbox | Docker containers, `--network none`, CPU/memory capped |
| Auth | JWT, per-document ownership and share permissions |

## How it fits together

```mermaid
flowchart LR
    A[Browser A<br/>React + Monaco + Yjs] <-->|WebSocket /ws| S[Spring Boot backend]
    B[Browser B<br/>React + Monaco + Yjs] <-->|WebSocket /ws| S
    S -->|Yjs updates, docs,<br/>versions, comments| DB[(PostgreSQL)]
    S -->|streamed prompts| AI[Ollama<br/>qwen2.5-coder:3b]
    S -->|throwaway container,<br/>no network| SB[Docker sandbox<br/>run code + terminal]
    S -->|import / commit / push| GH[GitHub API]
```

The backend is the relay and the memory: it fans Yjs updates out to
everyone in a document's room, stores them so a late joiner (or a
server restart) replays to the same state, and compacts the update
log into a snapshot when it grows large.

## Run it locally

Prerequisites: JDK 21+, Maven, Node.js 18+, Docker, and
[Ollama](https://ollama.com) with the model pulled
(`ollama pull qwen2.5-coder:3b`) for the AI features.

1. Copy `.env.example` to `.env` and fill in your values
   (database password and friends — never commit `.env`).
2. Start the database: `docker compose up -d`
   (PostgreSQL on port 5439).
3. Start the backend: `cd backend && mvn spring-boot:run`
   (API on http://localhost:8080; Flyway migrates on first start).
4. Start the frontend: `cd frontend && npm install && npm run dev`
   (app on http://localhost:5173).
5. Open the same document in two windows and type — that's the demo.

Tests: `cd backend && mvn test`

## Status

Built in phases, all working locally: foundation (REST + editor),
live collaboration, local AI, then accounts, sharing, projects,
sandbox, GitHub sync, preview/deploy and review. Public deployment
is in progress; until then it runs best on your own machine, which
is also where the AI stays fully private.

Run-code and the terminal execute real code in containers, so treat
a public instance as trusted-users-only unless you add rate limits
and invite-only signup first.

## Why I built it

Most collaborative editors are either heavyweight cloud products or
single-user tools with a share button. LiveDoc is the middle:
genuinely live, multi-user editing with an AI assistant, running
entirely on hardware you control.
