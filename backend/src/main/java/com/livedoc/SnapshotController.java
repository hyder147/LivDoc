package com.livedoc;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Base64;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/docs/{docId}/snapshot")
@CrossOrigin(origins = "http://localhost:5173")
public class SnapshotController {

    private final JdbcTemplate jdbc;

    public SnapshotController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record SnapshotRequest(String updateBase64) {}

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> compact(@PathVariable UUID docId,
                                                       @RequestBody SnapshotRequest request) {
        byte[] snapshot;
        try {
            snapshot = Base64.getDecoder().decode(request.updateBase64());
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid snapshot data"));
        }
        if (snapshot.length == 0 || snapshot.length > 20_000_000) {
            return ResponseEntity.badRequest().body(Map.of("error", "Snapshot size not allowed"));
        }
        Integer before = jdbc.queryForObject(
                "SELECT COUNT(*) FROM document_updates WHERE document_id = ?",
                Integer.class, docId);
        jdbc.update("DELETE FROM document_updates WHERE document_id = ?", docId);
        jdbc.update("INSERT INTO document_updates (document_id, update_data) VALUES (?, ?)",
                docId, snapshot);
        System.out.println("Compacted document " + docId + ": " + before + " updates -> 1 snapshot");
        return ResponseEntity.ok(Map.of("before", before == null ? 0 : before, "after", 1));
    }
}
