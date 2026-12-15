package com.livedoc;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class TerminalWebSocketHandler extends TextWebSocketHandler {

    private final JwtService jwtService;
    private final JdbcTemplate jdbc;
    private final Map<String, Process> processes = new ConcurrentHashMap<>();
    private final Map<String, Path> workspaces = new ConcurrentHashMap<>();

    public TerminalWebSocketHandler(JwtService jwtService, JdbcTemplate jdbc) {
        this.jwtService = jwtService;
        this.jdbc = jdbc;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        Map<String, String> params = parseQuery(session.getUri() == null ? "" : session.getUri().getQuery());
        String token = params.getOrDefault("token", "");
        String projectId = params.getOrDefault("projectId", "");
        String userId;
        try {
            userId = jwtService.parse(token).getSubject();
        } catch (Exception e) {
            session.sendMessage(new TextMessage("\r\n[Terminal: login required]\r\n"));
            session.close(CloseStatus.NOT_ACCEPTABLE);
            return;
        }

        Path workspace = Files.createTempDirectory("livedoc-terminal-");
        workspaces.put(session.getId(), workspace);
        int fileCount = exportProjectFiles(projectId, userId, workspace);

        List<String> command = new ArrayList<>(List.of(
                "docker", "run", "--rm", "-i",
                "--network", "none",
                "--memory", "512m", "--cpus", "1", "--pids-limit", "256",
                "-v", workspace.toAbsolutePath() + ":/workspace",
                "-w", "/workspace",
                "livedoc-sandbox",
                "script", "-qec", "bash", "/dev/null"));

        Process process = new ProcessBuilder(command)
                .redirectErrorStream(true)
                .start();
        processes.put(session.getId(), process);

        session.sendMessage(new TextMessage(
                "\r\nLiveDoc sandbox terminal (no internet, 512MB RAM, 1 CPU)\r\n" +
                (fileCount > 0
                        ? fileCount + " project file(s) copied in. Changes here do not sync back yet.\r\n"
                        : "Empty workspace. Open a project file first to copy project files in.\r\n")));

        Thread reader = new Thread(() -> {
            try (InputStream in = process.getInputStream()) {
                byte[] buffer = new byte[4096];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (session.isOpen()) {
                        session.sendMessage(new TextMessage(
                                new String(buffer, 0, n, StandardCharsets.UTF_8)));
                    }
                }
            } catch (Exception ignored) {
            }
            try {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage("\r\n[Terminal session ended]\r\n"));
                    session.close();
                }
            } catch (Exception ignored) {
            }
        });
        reader.setDaemon(true);
        reader.start();
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        Process process = processes.get(session.getId());
        if (process == null || !process.isAlive()) return;
        OutputStream stdin = process.getOutputStream();
        stdin.write(message.getPayload().getBytes(StandardCharsets.UTF_8));
        stdin.flush();
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Process process = processes.remove(session.getId());
        if (process != null) process.destroyForcibly();
        Path workspace = workspaces.remove(session.getId());
        if (workspace != null) deleteRecursively(workspace.toFile());
    }

    private int exportProjectFiles(String projectId, String userId, Path workspace) {
        if (projectId == null || projectId.isBlank()) return 0;
        try {
            UUID pid = UUID.fromString(projectId);
            List<Map<String, Object>> files = jdbc.query(
                    "SELECT d.file_path, d.title, d.content FROM documents d " +
                    "JOIN projects p ON p.id = d.project_id " +
                    "WHERE d.project_id = ? AND p.owner_id = ?",
                    (rs, rowNum) -> Map.<String, Object>of(
                            "filePath", rs.getString("file_path") == null ? rs.getString("title") : rs.getString("file_path"),
                            "content", rs.getString("content") == null ? "" : rs.getString("content")),
                    pid, UUID.fromString(userId));
            int count = 0;
            for (Map<String, Object> file : files) {
                String relative = String.valueOf(file.get("filePath")).replaceAll("^/+", "");
                if (relative.contains("..")) continue;
                Path target = workspace.resolve(relative).normalize();
                if (!target.startsWith(workspace)) continue;
                Files.createDirectories(target.getParent());
                Files.writeString(target, String.valueOf(file.get("content")));
                count++;
            }
            return count;
        } catch (Exception e) {
            System.out.println("Terminal file export failed: " + e.getMessage());
            return 0;
        }
    }

    private Map<String, String> parseQuery(String query) {
        Map<String, String> params = new ConcurrentHashMap<>();
        if (query == null || query.isBlank()) return params;
        for (String pair : query.split("&")) {
            String[] parts = pair.split("=", 2);
            if (parts.length == 2) {
                params.put(URLDecoder.decode(parts[0], StandardCharsets.UTF_8),
                        URLDecoder.decode(parts[1], StandardCharsets.UTF_8));
            }
        }
        return params;
    }

    private void deleteRecursively(File file) {
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursively(child);
        }
        file.delete();
    }
}
