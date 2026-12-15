package com.livedoc;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/docs")
@CrossOrigin(origins = "http://localhost:5173")
public class DocumentController {

    private final DocumentRepository repository;
    private final JdbcTemplate jdbc;

    public DocumentController(DocumentRepository repository, JdbcTemplate jdbc) {
        this.repository = repository;
        this.jdbc = jdbc;
    }

    @GetMapping
    public List<Map<String, Object>> listDocuments(@AuthenticationPrincipal String userId) {
        UUID me = UUID.fromString(userId);
        return repository.findAll().stream()
                .filter(doc -> doc.getOwnerId() == null || doc.getOwnerId().equals(me))
                .map(doc -> Map.<String, Object>of(
                        "id", doc.getId(),
                        "title", doc.getTitle() == null ? "Untitled" : doc.getTitle(),
                        "version", doc.getVersion() == null ? 0 : doc.getVersion(),
                        "language", doc.getLanguage() == null ? "java" : doc.getLanguage(),
                        "projectId", doc.getProjectId() == null ? "" : doc.getProjectId().toString(),
                        "filePath", doc.getFilePath() == null ? "" : doc.getFilePath()))
                .toList();
    }

    @GetMapping("/welcome")
    public ResponseEntity<Document> getWelcomeDoc() {
        return repository.findAll().stream().findFirst()
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/{id}")
    public ResponseEntity<Document> getDoc(@PathVariable UUID id,
                                           @RequestParam(required = false) String share,
                                           @AuthenticationPrincipal String userId) {
        return repository.findById(id).map(doc -> {
            String permission = resolvePermission(doc, share, userId);
            if (permission == null) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).<Document>build();
            }
            doc.setPermission(permission);
            return ResponseEntity.ok(doc);
        }).orElse(ResponseEntity.notFound().build());
    }

    // owner -> "owner", unowned legacy doc -> "edit", valid share token -> its permission, else null
    private String resolvePermission(Document doc, String share, String userId) {
        if (userId != null && doc.getOwnerId() != null
                && doc.getOwnerId().equals(UUID.fromString(userId))) {
            return "owner";
        }
        if (doc.getOwnerId() == null) {
            return "edit";
        }
        if (share != null && !share.isBlank()) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT permission FROM document_shares WHERE document_id = ? AND token = ?",
                    doc.getId(), share);
            if (!rows.isEmpty()) {
                return (String) rows.get(0).get("permission");
            }
        }
        return null;
    }

    public record ShareRequest(String permission) {}

    @PostMapping("/{id}/share")
    public ResponseEntity<Map<String, Object>> createShare(@PathVariable UUID id,
                                                           @RequestBody ShareRequest request,
                                                           @AuthenticationPrincipal String userId) {
        return repository.findById(id).map(doc -> {
            if (doc.getOwnerId() == null || !doc.getOwnerId().equals(UUID.fromString(userId))) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.<String, Object>of("error", "Only the owner can share this document"));
            }
            String permission = "view".equals(request.permission()) ? "view" : "edit";
            String token = UUID.randomUUID().toString().replace("-", "");
            jdbc.update("INSERT INTO document_shares (id, document_id, token, permission) VALUES (?, ?, ?, ?)",
                    UUID.randomUUID(), id, token, permission);
            return ResponseEntity.ok(Map.<String, Object>of("token", token, "permission", permission));
        }).orElse(ResponseEntity.notFound().build());
    }

    @PostMapping
    public ResponseEntity<Document> createDoc(@RequestBody Document newDoc, @AuthenticationPrincipal String userId) {
        Document doc = new Document();
        doc.setTitle(newDoc.getTitle() == null || newDoc.getTitle().isBlank()
                ? "Untitled" : newDoc.getTitle());
        doc.setContent(newDoc.getContent() == null ? "" : newDoc.getContent());
        doc.setVersion(0L);
        doc.setOwnerId(UUID.fromString(userId));
        doc.setProjectId(newDoc.getProjectId());
        doc.setFilePath(newDoc.getFilePath());
        if (newDoc.getLanguage() != null && !newDoc.getLanguage().isBlank()) {
            doc.setLanguage(newDoc.getLanguage());
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(repository.save(doc));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Document> updateDoc(@PathVariable UUID id, @RequestBody Document updatedDoc, @AuthenticationPrincipal String userId) {
        return repository.findById(id).map(doc -> {
            if (updatedDoc.getTitle() != null && !updatedDoc.getTitle().isBlank()) {
                doc.setTitle(updatedDoc.getTitle());
            }
            if (updatedDoc.getLanguage() != null && !updatedDoc.getLanguage().isBlank()) {
                doc.setLanguage(updatedDoc.getLanguage());
            }
            if (doc.getOwnerId() == null) {
                doc.setOwnerId(UUID.fromString(userId));
            }
            doc.setContent(updatedDoc.getContent());
            doc.setVersion(doc.getVersion() + 1);
            Document saved = repository.save(doc);
            jdbc.update("INSERT INTO document_versions (document_id, version, title, content, language) VALUES (?, ?, ?, ?, ?)",
                    saved.getId(), saved.getVersion(), saved.getTitle(), saved.getContent(), saved.getLanguage());
            return ResponseEntity.ok(saved);
        }).orElse(ResponseEntity.notFound().build());
    }

    public record RenameRequest(String name) {}

    @org.springframework.web.bind.annotation.PatchMapping("/{id}/rename")
    public ResponseEntity<Map<String, Object>> renameDoc(@PathVariable UUID id,
                                                         @RequestBody RenameRequest req,
                                                         @AuthenticationPrincipal String userId) {
        if (req.name() == null || req.name().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Name cannot be empty"));
        }
        return repository.findById(id).map(doc -> {
            UUID me = UUID.fromString(userId);
            if (doc.getOwnerId() != null && !doc.getOwnerId().equals(me)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.<String, Object>of("error", "Only the owner can rename"));
            }
            String name = req.name().trim();
            if (doc.getProjectId() != null) {
                String oldPath = doc.getFilePath() == null ? "" : doc.getFilePath();
                int slash = oldPath.lastIndexOf('/');
                String folder = slash >= 0 ? oldPath.substring(0, slash + 1) : "";
                doc.setFilePath(name.contains("/") ? name : folder + name);
                doc.setTitle(name.substring(name.lastIndexOf('/') + 1));
            } else {
                doc.setTitle(name);
            }
            repository.save(doc);
            return ResponseEntity.ok(Map.<String, Object>of(
                    "id", doc.getId().toString(),
                    "title", doc.getTitle(),
                    "filePath", doc.getFilePath() == null ? "" : doc.getFilePath()));
        }).orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteDoc(@PathVariable UUID id,
                                                         @AuthenticationPrincipal String userId) {
        return repository.findById(id).map(doc -> {
            UUID me = UUID.fromString(userId);
            if (doc.getOwnerId() != null && !doc.getOwnerId().equals(me)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.<String, Object>of("error", "Only the owner can delete this document"));
            }
            jdbc.update("DELETE FROM document_versions WHERE document_id = ?", id);
            jdbc.update("DELETE FROM document_updates WHERE document_id = ?", id);
            repository.delete(doc);
            return ResponseEntity.ok(Map.<String, Object>of("deleted", id.toString()));
        }).orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/{id}/versions")
    public List<Map<String, Object>> listVersions(@PathVariable UUID id) {
        return jdbc.query(
            "SELECT id, version, title, language, length(content) AS chars, created_at " +
            "FROM document_versions WHERE document_id = ? ORDER BY version DESC",
            (rs, rowNum) -> Map.<String, Object>of(
                    "id", rs.getLong("id"),
                    "version", rs.getLong("version"),
                    "title", rs.getString("title") == null ? "Untitled" : rs.getString("title"),
                    "language", rs.getString("language") == null ? "java" : rs.getString("language"),
                    "chars", rs.getInt("chars"),
                    "createdAt", rs.getTimestamp("created_at").toString()),
            id);
    }

    @GetMapping("/{id}/versions/{versionId}")
    public ResponseEntity<Map<String, Object>> getVersion(@PathVariable UUID id, @PathVariable Long versionId) {
        List<Map<String, Object>> rows = jdbc.query(
            "SELECT version, title, content, language FROM document_versions WHERE document_id = ? AND id = ?",
            (rs, rowNum) -> Map.<String, Object>of(
                    "version", rs.getLong("version"),
                    "title", rs.getString("title") == null ? "Untitled" : rs.getString("title"),
                    "content", rs.getString("content") == null ? "" : rs.getString("content"),
                    "language", rs.getString("language") == null ? "java" : rs.getString("language")),
            id, versionId);
        return rows.isEmpty() ? ResponseEntity.notFound().build() : ResponseEntity.ok(rows.get(0));
    }
}