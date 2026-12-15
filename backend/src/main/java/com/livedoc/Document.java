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
    private String language = "java";
    @Column(name = "owner_id")
    private UUID ownerId;
    @Column(name = "project_id")
    private UUID projectId;
    @Column(name = "file_path")
    private String filePath;
    @jakarta.persistence.Transient
    private String permission;
    public UUID getId() { return id; } public void setId(UUID id) { this.id = id; }
    public String getTitle() { return title; } public void setTitle(String title) { this.title = title; }
    public String getContent() { return content; } public void setContent(String content) { this.content = content; }
    public Long getVersion() { return version; } public void setVersion(Long version) { this.version = version; }

    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }

    public UUID getOwnerId() { return ownerId; }
    public void setOwnerId(UUID ownerId) { this.ownerId = ownerId; }

    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }

    public String getFilePath() { return filePath; }
    public void setFilePath(String filePath) { this.filePath = filePath; }

    public String getPermission() { return permission; }
    public void setPermission(String permission) { this.permission = permission; }
}
