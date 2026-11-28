package com.livedoc;
import jakarta.persistence.*;
import java.util.UUID;
@Entity
@Table(name = "documents")
public class Document {
    @Id @GeneratedValue(strategy = GenerationType.UUID) private UUID id;
    private String title;
    @Column(columnDefinition = "TEXT") private String content;
    private Long version;
    public UUID getId() { return id; } public void setId(UUID id) { this.id = id; }
    public String getTitle() { return title; } public void setTitle(String title) { this.title = title; }
    public String getContent() { return content; } public void setContent(String content) { this.content = content; }
    public Long getVersion() { return version; } public void setVersion(Long version) { this.version = version; }
}
