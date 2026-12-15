package com.livedoc;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/docs/{docId}/file")
@CrossOrigin(origins = "http://localhost:5173")
public class FileController {

    private final JdbcTemplate jdbc;

    public FileController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> upload(@PathVariable UUID docId,
                                                      @RequestParam("file") MultipartFile file) throws Exception {
        if (file.getSize() > 25 * 1024 * 1024) {
            return ResponseEntity.badRequest().body(Map.of("error", "File too large (25MB max)"));
        }
        jdbc.update(
                "INSERT INTO document_files (document_id, file_name, mime_type, data) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT (document_id) DO UPDATE SET file_name = EXCLUDED.file_name, " +
                "mime_type = EXCLUDED.mime_type, data = EXCLUDED.data",
                docId,
                file.getOriginalFilename() == null ? "file" : file.getOriginalFilename(),
                file.getContentType() == null ? "application/octet-stream" : file.getContentType(),
                file.getBytes());
        return ResponseEntity.ok(Map.of("stored", true, "size", file.getSize()));
    }

    @GetMapping
    public ResponseEntity<byte[]> download(@PathVariable UUID docId) {
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT file_name, mime_type, data FROM document_files WHERE document_id = ?",
                (rs, rowNum) -> Map.<String, Object>of(
                        "fileName", rs.getString("file_name"),
                        "mimeType", rs.getString("mime_type"),
                        "data", rs.getBytes("data")),
                docId);
        if (rows.isEmpty()) return ResponseEntity.notFound().build();
        Map<String, Object> row = rows.get(0);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=\"" + row.get("fileName") + "\"")
                .contentType(MediaType.parseMediaType(String.valueOf(row.get("mimeType"))))
                .body((byte[]) row.get("data"));
    }
}
