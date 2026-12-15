package com.livedoc;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.security.SecureRandom;
import java.util.Map;
import java.util.UUID;

@RestController
@CrossOrigin(origins = "http://localhost:5173")
public class DeployController {

    private final JdbcTemplate jdbc;
    private final SecureRandom random = new SecureRandom();

    public DeployController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record DeployRequest(String projectId, String name, String html) {}

    @PostMapping("/api/deploy")
    public ResponseEntity<Map<String, Object>> deploy(@RequestBody DeployRequest req,
                                                      Authentication auth) {
        if (req.html() == null || req.html().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Nothing to deploy. Open Preview first."));
        }
        if (req.html().length() > 2 * 1024 * 1024) {
            return ResponseEntity.badRequest().body(Map.of("error", "Page too large (2MB max)"));
        }
        UUID userId = UUID.fromString(auth.getName());
        UUID projectId = req.projectId() == null || req.projectId().isBlank()
                ? null : UUID.fromString(req.projectId());
        String base = (req.name() == null ? "site" : req.name())
                .toLowerCase().replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        if (base.isBlank()) base = "site";
        if (base.length() > 40) base = base.substring(0, 40);

        var existing = projectId == null
                ? java.util.List.<String>of()
                : jdbc.query("SELECT slug FROM deployments WHERE project_id = ? AND owner_id = ?",
                        (rs, n) -> rs.getString(1), projectId, userId);
        String slug;
        if (!existing.isEmpty()) {
            slug = existing.get(0);
            jdbc.update("UPDATE deployments SET html = ?, updated_at = now() WHERE slug = ?",
                    req.html(), slug);
        } else {
            slug = base + "-" + randomSuffix();
            jdbc.update("INSERT INTO deployments (id, project_id, slug, html, owner_id) VALUES (?, ?, ?, ?, ?)",
                    UUID.randomUUID(), projectId, slug, req.html(), userId);
        }
        return ResponseEntity.ok(Map.of(
                "slug", slug,
                "url", "http://localhost:8080/p/" + slug));
    }

    @GetMapping(value = "/p/{slug}", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> serve(@PathVariable String slug) {
        var rows = jdbc.query("SELECT html FROM deployments WHERE slug = ?",
                (rs, n) -> rs.getString(1), slug);
        if (rows.isEmpty()) {
            return ResponseEntity.status(404)
                    .contentType(MediaType.TEXT_HTML)
                    .body("<h1>404</h1><p>This LiveDoc deployment does not exist.</p>");
        }
        return ResponseEntity.ok()
                .contentType(MediaType.TEXT_HTML)
                .header("Content-Security-Policy", "sandbox allow-scripts allow-modals")
                .body(rows.get(0));
    }

    private String randomSuffix() {
        String chars = "abcdefghijklmnopqrstuvwxyz0123456789";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 6; i++) sb.append(chars.charAt(random.nextInt(chars.length())));
        return sb.toString();
    }
}
