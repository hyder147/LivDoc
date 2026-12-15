package com.livedoc;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/docs")
@CrossOrigin(origins = "http://localhost:5173")
public class DocumentController {

    private final DocumentRepository repository;

    public DocumentController(DocumentRepository repository) {
        this.repository = repository;
    }

    @GetMapping("/welcome")
    public ResponseEntity<Document> getWelcomeDoc() {
        return repository.findAll().stream().findFirst()
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/{id}")
    public ResponseEntity<Document> getDoc(@PathVariable UUID id) {
        return repository.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @PostMapping
    public ResponseEntity<Document> createDoc(@RequestBody Document newDoc) {
        Document doc = new Document();
        doc.setTitle(newDoc.getTitle() == null || newDoc.getTitle().isBlank()
                ? "Untitled" : newDoc.getTitle());
        doc.setContent(newDoc.getContent() == null ? "" : newDoc.getContent());
        doc.setVersion(0L);
        return ResponseEntity.status(HttpStatus.CREATED).body(repository.save(doc));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Document> updateDoc(@PathVariable UUID id, @RequestBody Document updatedDoc) {
        return repository.findById(id).map(doc -> {
            if (updatedDoc.getTitle() != null && !updatedDoc.getTitle().isBlank()) {
                doc.setTitle(updatedDoc.getTitle());
            }
            doc.setContent(updatedDoc.getContent());
            doc.setVersion(doc.getVersion() + 1);
            return ResponseEntity.ok(repository.save(doc));
        }).orElse(ResponseEntity.notFound().build());
    }
}