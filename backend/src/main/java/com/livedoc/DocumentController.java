package com.livedoc;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.UUID;
@RestController
@RequestMapping("/api/docs")
@CrossOrigin(origins = "http://localhost:5173")
public class DocumentController {
    private final DocumentRepository repository;
    public DocumentController(DocumentRepository repository) { this.repository = repository; }
    @GetMapping("/welcome")
    public ResponseEntity<Document> getWelcomeDoc() {
        return repository.findAll().stream().findFirst().map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }
    @PutMapping("/{id}")
    public ResponseEntity<Document> updateDoc(@PathVariable UUID id, @RequestBody Document updatedDoc) {
        return repository.findById(id).map(doc -> {
            doc.setContent(updatedDoc.getContent());
            doc.setVersion(doc.getVersion() + 1);
            return ResponseEntity.ok(repository.save(doc));
        }).orElse(ResponseEntity.notFound().build());
    }
}
