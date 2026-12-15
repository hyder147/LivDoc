package com.livedoc;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
@CrossOrigin(origins = "http://localhost:5173")
public class ProjectController {

    private final JdbcTemplate jdbc;

    public ProjectController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record ProjectRequest(String name) {}

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@RequestBody ProjectRequest request,
                                                      @AuthenticationPrincipal String userId) {
        String name = request.name() == null || request.name().isBlank()
                ? "Untitled Project" : request.name().trim();
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO projects (id, name, owner_id) VALUES (?, ?, ?)",
                id, name, UUID.fromString(userId));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("id", id.toString(), "name", name, "fileCount", 0));
    }

    @GetMapping
    public List<Map<String, Object>> list(@AuthenticationPrincipal String userId) {
        return jdbc.query(
                "SELECT p.id, p.name, COUNT(d.id) AS file_count FROM projects p " +
                "LEFT JOIN documents d ON d.project_id = p.id " +
                "WHERE p.owner_id = ? GROUP BY p.id, p.name, p.created_at ORDER BY p.created_at ASC",
                (rs, rowNum) -> Map.<String, Object>of(
                        "id", rs.getString("id"),
                        "name", rs.getString("name"),
                        "fileCount", rs.getInt("file_count")),
                UUID.fromString(userId));
    }

    @DeleteMapping("/{id}")
    @Transactional
    public ResponseEntity<Map<String, Object>> delete(@PathVariable UUID id,
                                                      @AuthenticationPrincipal String userId) {
        Integer owned = jdbc.queryForObject(
                "SELECT COUNT(*) FROM projects WHERE id = ? AND owner_id = ?",
                Integer.class, id, UUID.fromString(userId));
        if (owned == null || owned == 0) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Only the owner can delete this project"));
        }
        jdbc.update("DELETE FROM document_versions WHERE document_id IN (SELECT id FROM documents WHERE project_id = ?)", id);
        jdbc.update("DELETE FROM document_updates WHERE document_id IN (SELECT id FROM documents WHERE project_id = ?)", id);
        jdbc.update("DELETE FROM document_comments WHERE document_id IN (SELECT id FROM documents WHERE project_id = ?)", id);
        jdbc.update("DELETE FROM documents WHERE project_id = ?", id);
        jdbc.update("DELETE FROM projects WHERE id = ?", id);
        return ResponseEntity.ok(Map.of("deleted", id.toString()));
    }
}
