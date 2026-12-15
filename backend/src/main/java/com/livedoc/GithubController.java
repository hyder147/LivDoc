package com.livedoc;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@RestController
@RequestMapping("/api/github")
@CrossOrigin(origins = "http://localhost:5173")
public class GithubController {

    private final JdbcTemplate jdbc;
    private final HttpClient client = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(20))
            .build();

    private static final Set<String> TEXT_EXTS = Set.of(
            "java","py","js","ts","jsx","tsx","c","h","cpp","cs","go","rs","php","html","css",
            "sql","json","md","txt","xml","yml","yaml","properties","gradle","sh","bat","csv",
            "env","gitignore","dockerfile","vue","svelte","scss","swift","kt","rb","lua","dart",
            "toml","ini","cfg","conf","rst","tex","ps1");
    private static final Set<String> SKIP_DIRS = Set.of(
            "node_modules/",".git/","target/","dist/","build/",".idea/","__pycache__/");

    public GithubController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record ImportRequest(String repoUrl, String token) {}

    @PostMapping("/import")
    public ResponseEntity<Map<String, Object>> importRepo(@RequestBody ImportRequest req,
                                                          Authentication auth) {
        try {
            String url = req.repoUrl() == null ? "" : req.repoUrl().trim();
            url = url.replace("https://github.com/", "").replace("http://github.com/", "");
            if (url.endsWith(".git")) url = url.substring(0, url.length() - 4);
            if (url.endsWith("/")) url = url.substring(0, url.length() - 1);
            String[] parts = url.split("/");
            if (parts.length < 2) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Use format: https://github.com/owner/repo"));
            }
            String owner = parts[0];
            String repo = parts[1];

            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.github.com/repos/" + owner + "/" + repo + "/zipball"))
                    .header("Accept", "application/vnd.github+json")
                    .header("User-Agent", "LiveDoc")
                    .timeout(Duration.ofSeconds(120))
                    .GET();
            if (req.token() != null && !req.token().isBlank()) {
                builder.header("Authorization", "Bearer " + req.token().trim());
            }
            HttpResponse<byte[]> response = client.send(builder.build(),
                    HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 404) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Repo not found. Private repos need a GitHub token."));
            }
            if (response.statusCode() != 200) {
                return ResponseEntity.status(502).body(Map.of(
                        "error", "GitHub error " + response.statusCode()));
            }

            UUID userId = UUID.fromString(auth.getName());
            UUID projectId = UUID.randomUUID();
            jdbc.update("INSERT INTO projects (id, name, owner_id) VALUES (?, ?, ?)",
                    projectId, repo, userId);
            jdbc.update("INSERT INTO project_github (project_id, repo_owner, repo_name) VALUES (?, ?, ?) "
                    + "ON CONFLICT (project_id) DO NOTHING", projectId, owner, repo);
            if (req.token() != null && !req.token().isBlank()) {
                jdbc.update("INSERT INTO github_tokens (user_id, token) VALUES (?, ?) "
                        + "ON CONFLICT (user_id) DO UPDATE SET token = EXCLUDED.token",
                        userId, req.token().trim());
            }

            int imported = 0;
            int skipped = 0;
            try (ZipInputStream zip = new ZipInputStream(
                    new ByteArrayInputStream(response.body()))) {
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null && imported < 300) {
                    String name = entry.getName();
                    int slash = name.indexOf('/');
                    if (slash < 0) continue;
                    String path = name.substring(slash + 1);
                    if (path.isBlank() || entry.isDirectory()) continue;
                    if (SKIP_DIRS.stream().anyMatch(path::contains)) { skipped++; continue; }
                    String fileName = path.substring(path.lastIndexOf('/') + 1);
                    String ext = fileName.contains(".")
                            ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase() : "";
                    if (!ext.isEmpty() && !TEXT_EXTS.contains(ext)) { skipped++; continue; }
                    byte[] bytes = zip.readAllBytes();
                    if (bytes.length > 1024 * 1024) { skipped++; continue; }
                    String content = new String(bytes, StandardCharsets.UTF_8);
                    jdbc.update("INSERT INTO documents (id, title, content, version, owner_id, language, project_id, file_path) "
                                    + "VALUES (?, ?, ?, 0, ?, ?, ?, ?)",
                            UUID.randomUUID(), fileName, content, userId,
                            languageFor(ext), projectId, path);
                    imported++;
                }
            }
            return ResponseEntity.ok(Map.of(
                    "projectId", projectId.toString(),
                    "projectName", repo,
                    "imported", imported,
                    "skipped", skipped));
        } catch (Exception e) {
            return ResponseEntity.status(502).body(Map.of("error", String.valueOf(e.getMessage())));
        }
    }

    public record PushRequest(String projectId, String message, String token) {}

    @PostMapping("/push")
    public ResponseEntity<Map<String, Object>> push(@RequestBody PushRequest req,
                                                    Authentication auth) {
        try {
            UUID userId = UUID.fromString(auth.getName());
            UUID projectId = UUID.fromString(req.projectId());
            if (req.token() != null && !req.token().isBlank()) {
                jdbc.update("INSERT INTO github_tokens (user_id, token) VALUES (?, ?) "
                        + "ON CONFLICT (user_id) DO UPDATE SET token = EXCLUDED.token",
                        userId, req.token().trim());
            }
            var links = jdbc.query("SELECT repo_owner, repo_name, branch FROM project_github WHERE project_id = ?",
                    (rs, n) -> new String[]{rs.getString(1), rs.getString(2), rs.getString(3)}, projectId);
            if (links.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "This project is not linked to GitHub. Import it from GitHub first."));
            }
            var tokens = jdbc.query("SELECT token FROM github_tokens WHERE user_id = ?",
                    (rs, n) -> rs.getString(1), userId);
            if (tokens.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "GitHub token required. Paste a fine-grained token with Contents read/write."));
            }
            String token = tokens.get(0);
            String owner = links.get(0)[0];
            String repo = links.get(0)[1];
            String branch = links.get(0)[2];
            String base = "https://api.github.com/repos/" + owner + "/" + repo;

            var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
            // current branch head + tree
            var ref = githubJson("GET", base + "/git/ref/heads/" + branch, token, null, mapper);
            String headSha = ref.path("object").path("sha").asText();
            var headCommit = githubJson("GET", base + "/git/commits/" + headSha, token, null, mapper);
            String baseTree = headCommit.path("tree").path("sha").asText();

            // blobs for every project file
            var files = jdbc.query(
                    "SELECT file_path, content FROM documents WHERE project_id = ? AND file_path IS NOT NULL",
                    (rs, n) -> new String[]{rs.getString(1), rs.getString(2)}, projectId);
            if (files.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Project has no files"));
            }
            var treeItems = new java.util.ArrayList<Map<String, Object>>();
            for (String[] file : files) {
                var blob = githubJson("POST", base + "/git/blobs", token,
                        Map.of("content", file[1], "encoding", "utf-8"), mapper);
                treeItems.add(Map.of(
                        "path", file[0],
                        "mode", "100644",
                        "type", "blob",
                        "sha", blob.path("sha").asText()));
            }
            var tree = githubJson("POST", base + "/git/trees", token,
                    Map.of("base_tree", baseTree, "tree", treeItems), mapper);
            String message = req.message() == null || req.message().isBlank()
                    ? "Update from LiveDoc" : req.message().trim();
            var commit = githubJson("POST", base + "/git/commits", token,
                    Map.of("message", message,
                            "tree", tree.path("sha").asText(),
                            "parents", java.util.List.of(headSha)), mapper);
            githubJson("PATCH", base + "/git/refs/heads/" + branch, token,
                    Map.of("sha", commit.path("sha").asText()), mapper);
            return ResponseEntity.ok(Map.of(
                    "pushed", files.size(),
                    "commit", commit.path("sha").asText(),
                    "url", "https://github.com/" + owner + "/" + repo + "/commit/" + commit.path("sha").asText()));
        } catch (Exception e) {
            return ResponseEntity.status(502).body(Map.of("error", String.valueOf(e.getMessage())));
        }
    }

    private com.fasterxml.jackson.databind.JsonNode githubJson(
            String method, String url, String token, Object body,
            com.fasterxml.jackson.databind.ObjectMapper mapper) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Accept", "application/vnd.github+json")
                .header("Authorization", "Bearer " + token)
                .header("User-Agent", "LiveDoc")
                .timeout(Duration.ofSeconds(60));
        if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)));
        }
        HttpResponse<String> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 300) {
            throw new RuntimeException("GitHub " + response.statusCode() + ": "
                    + response.body().substring(0, Math.min(300, response.body().length())));
        }
        return mapper.readTree(response.body());
    }

    private String languageFor(String ext) {
        return switch (ext) {
            case "java" -> "java";
            case "py" -> "python";
            case "js", "jsx" -> "javascript";
            case "ts", "tsx" -> "typescript";
            case "c", "h" -> "c";
            case "cpp" -> "cpp";
            case "cs" -> "csharp";
            case "php" -> "php";
            case "go" -> "go";
            case "rs" -> "rust";
            case "html" -> "html";
            case "css", "scss" -> "css";
            case "sql" -> "sql";
            case "json" -> "json";
            case "md" -> "markdown";
            default -> "plaintext";
        };
    }
}
