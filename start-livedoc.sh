#!/usr/bin/env bash
# LiveDoc one-command starter for Tanjiro's laptop (Kali, ~/livedoc).
# Usage:
#   ./start-livedoc.sh            start DB + Ollama + backend + frontend (local only)
#   ./start-livedoc.sh --tunnel   same, plus Cloudflare quick tunnel (public link)
#   ./start-livedoc.sh --status   show what is up, start nothing
#   ./start-livedoc.sh --stop     stop backend/frontend/tunnel started by this script
# Safe to re-run: anything already healthy is left alone.
set -u

LIVEDOC_DIR="${LIVEDOC_DIR:-$HOME/livedoc}"
LOG_DIR="$LIVEDOC_DIR/.livedoc-logs"
MODE="${1:-start}"

say()  { printf '%s\n' "$*"; }
fail() { say "STOP: $*"; exit 1; }

http_code() { curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$1" 2>/dev/null || echo 000; }
port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null && { exec 3>&- 3<&-; return 0; } || return 1; }

status() {
  say "LiveDoc status ($LIVEDOC_DIR)"
  [ "$(http_code http://localhost:8080/api/docs/welcome)" = "200" ] \
    && say "  backend  UP    http://localhost:8080" || say "  backend  down"
  port_busy 5173 && say "  frontend UP    http://localhost:5173" || say "  frontend down"
  port_busy 11434 && say "  ollama   UP    http://localhost:11434" || say "  ollama   down (AI features need it)"
  if [ -f "$LOG_DIR/tunnel.url" ] && [ -f "$LOG_DIR/tunnel.pid" ] && kill -0 "$(cat "$LOG_DIR/tunnel.pid")" 2>/dev/null; then
    say "  tunnel   UP    $(cat "$LOG_DIR/tunnel.url")"
  else
    say "  tunnel   down"
  fi
}

stop_all() {
  for name in tunnel frontend backend; do
    pid_file="$LOG_DIR/$name.pid"
    if [ -f "$pid_file" ]; then
      pid="$(cat "$pid_file")"
      if kill -0 "$pid" 2>/dev/null; then
        # Kill the whole process group so mvn/npm children die too.
        kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null
        say "stopped $name (pid $pid)"
      fi
      rm -f "$pid_file"
    fi
  done
  rm -f "$LOG_DIR/tunnel.url"
  say "Database and Ollama left running (they are cheap and shared). Docker: 'docker compose down' in $LIVEDOC_DIR if you want it fully off."
}

case "$MODE" in
  --status) status; exit 0 ;;
  --stop)   stop_all; exit 0 ;;
  start|--tunnel) ;;
  *) fail "unknown option '$MODE' (use --tunnel, --status or --stop)" ;;
esac

[ -d "$LIVEDOC_DIR/backend" ] || fail "$LIVEDOC_DIR/backend not found. Is LiveDoc at ~/livedoc?"
[ -f "$LIVEDOC_DIR/.env" ]    || fail "$LIVEDOC_DIR/.env missing (DB_PASSWORD etc. live there)."
command -v docker >/dev/null  || fail "docker not found in PATH."
command -v mvn    >/dev/null  || fail "mvn not found in PATH."
command -v npm    >/dev/null  || fail "npm not found in PATH."
mkdir -p "$LOG_DIR"
cd "$LIVEDOC_DIR" || fail "cannot cd to $LIVEDOC_DIR"

# 1) Database
say "[1/4] Database..."
docker compose up -d >/dev/null 2>&1 || fail "docker compose up failed. Run 'docker compose up' here and read the error."
say "      up (postgres on 5439)"

# 2) Ollama (AI panel / review / autocomplete)
say "[2/4] Ollama..."
if port_busy 11434; then
  say "      already up"
elif command -v ollama >/dev/null; then
  nohup ollama serve >"$LOG_DIR/ollama.log" 2>&1 &
  for _ in $(seq 1 15); do port_busy 11434 && break; sleep 1; done
  port_busy 11434 && say "      started" || say "      WARNING: did not come up, see $LOG_DIR/ollama.log (app still works, AI won't)"
else
  say "      WARNING: ollama not installed/found, AI features will fail"
fi

# 3) Backend
say "[3/4] Backend..."
if [ "$(http_code http://localhost:8080/api/docs/welcome)" = "200" ]; then
  say "      already up and healthy, leaving it alone"
else
  if port_busy 8080; then
    say "      stale process on 8080, killing it first"
    fuser -k 8080/tcp >/dev/null 2>&1; sleep 2
  fi
  # Load .env safely: values can contain < > so 'source .env' breaks.
  while IFS='=' read -r key value; do
    case "$key" in ''|'#'*) ;; *) export "$key=$value" ;; esac
  done < .env
  export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(which java)")")")"
  setsid nohup mvn -f backend/pom.xml spring-boot:run >"$LOG_DIR/backend.log" 2>&1 &
  echo $! > "$LOG_DIR/backend.pid"
  say "      starting (first start can take 1-2 min)..."
  ok=0
  for _ in $(seq 1 60); do
    [ "$(http_code http://localhost:8080/api/docs/welcome)" = "200" ] && { ok=1; break; }
    kill -0 "$(cat "$LOG_DIR/backend.pid")" 2>/dev/null || break
    sleep 2
  done
  [ "$ok" = 1 ] || fail "backend did not become healthy. Last log lines:
$(tail -n 25 "$LOG_DIR/backend.log")"
  say "      up http://localhost:8080"
fi

# 4) Frontend
say "[4/4] Frontend..."
if port_busy 5173; then
  say "      already up http://localhost:5173"
else
  (cd frontend || exit 1; setsid nohup npm run dev >"$LOG_DIR/frontend.log" 2>&1 & echo $! > "$LOG_DIR/frontend.pid")
  ok=0
  for _ in $(seq 1 30); do port_busy 5173 && { ok=1; break; }; sleep 1; done
  [ "$ok" = 1 ] || fail "frontend did not start. Last log lines:
$(tail -n 25 "$LOG_DIR/frontend.log")"
  say "      up http://localhost:5173"
fi

say ""
say "LiveDoc is up:  http://localhost:5173"
say "Logs: $LOG_DIR   Stop: ./start-livedoc.sh --stop"

# Optional public tunnel (off by default: no rate limits yet, don't share publicly)
if [ "$MODE" = "--tunnel" ]; then
  CLOUDFLARED="$(command -v cloudflared || echo /tmp/cloudflared)"
  [ -x "$CLOUDFLARED" ] || fail "cloudflared not found (expected /tmp/cloudflared). Local LiveDoc is still up."
  if [ -f "$LOG_DIR/tunnel.pid" ] && kill -0 "$(cat "$LOG_DIR/tunnel.pid")" 2>/dev/null && [ -f "$LOG_DIR/tunnel.url" ]; then
    say "Tunnel already up: $(cat "$LOG_DIR/tunnel.url")"
  else
    say "Starting tunnel (http2 forced, QUIC is blocked on your network)..."
    setsid nohup "$CLOUDFLARED" tunnel --protocol http2 --url http://localhost:5173 >"$LOG_DIR/tunnel.log" 2>&1 &
    echo $! > "$LOG_DIR/tunnel.pid"
    url=""
    for _ in $(seq 1 30); do
      url="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG_DIR/tunnel.log" | head -n 1)"
      [ -n "$url" ] && break
      sleep 1
    done
    [ -n "$url" ] || fail "tunnel link did not appear in 30s. See $LOG_DIR/tunnel.log (local LiveDoc is still up)."
    echo "$url" > "$LOG_DIR/tunnel.url"
    say "Public link: $url"
    say "Share carefully: anyone with it can register. No rate limits yet."
  fi
fi
