package com.livedoc;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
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
@RequestMapping("/api/docs/{docId}/comments")
@CrossOrigin(origins = "http://localhost:5173")
public class CommentController {

    private final JdbcTemplate jdbc;

    public CommentController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record CommentRequest(int line, String author, String text) {}

    @GetMapping
    public List<Map<String, Object>> list(@PathVariable UUID docId) {
        return jdbc.query(
                "SELECT id, line_number, author_name, text, created_at " +
                "FROM document_comments WHERE document_id = ? ORDER BY created_at ASC",
                (rs, rowNum) -> Map.of(
                        "id", rs.getString("id"),
                        "line", rs.getInt("line_number"),
                        "author", rs.getString("author_name"),
                        "text", rs.getString("text"),
                        "createdAt", rs.getTimestamp("created_at").toString()
                ),
                docId);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@PathVariable UUID docId,
                                                      @RequestBody CommentRequest request) {
        String text = request.text() == null ? "" : request.text().trim();
        if (text.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Comment cannot be empty"));
        }
        if (text.length() > 1000) text = text.substring(0, 1000);
        String author = request.author() == null || request.author().isBlank()
                ? "Guest" : request.author().trim();
        UUID id = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO document_comments (id, document_id, line_number, author_name, text) " +
                "VALUES (?, ?, ?, ?, ?)",
                id, docId, Math.max(1, request.line()), author, text);
        return ResponseEntity.ok(Map.of(
                "id", id.toString(),
                "line", Math.max(1, request.line()),
                "author", author,
                "text", text));
    }

    @DeleteMapping("/{commentId}")
    public ResponseEntity<Map<String, String>> delete(@PathVariable UUID docId,
                                                      @PathVariable UUID commentId) {
        jdbc.update("DELETE FROM document_comments WHERE id = ? AND document_id = ?",
                commentId, docId);
        return ResponseEntity.ok(Map.of("status", "deleted"));
    }
}
