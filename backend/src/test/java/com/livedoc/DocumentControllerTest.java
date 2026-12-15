package com.livedoc;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DocumentControllerTest {

    private DocumentRepository repository;
    private JdbcTemplate jdbc;
    private DocumentController controller;
    private final UUID me = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        repository = mock(DocumentRepository.class);
        jdbc = mock(JdbcTemplate.class);
        controller = new DocumentController(repository, jdbc);
    }

    private Document doc(String title, UUID owner) {
        Document d = new Document();
        d.setId(UUID.randomUUID());
        d.setTitle(title);
        d.setContent("text");
        d.setVersion(1L);
        d.setOwnerId(owner);
        return d;
    }

    @Test
    void createDoc_setsOwnerAndVersionZero() {
        when(repository.save(any(Document.class))).thenAnswer(inv -> inv.getArgument(0));
        Document request = new Document();
        request.setTitle("My Doc");
        request.setContent("hello");

        var response = controller.createDoc(request, me.toString());

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(0L, response.getBody().getVersion());
        assertEquals(me, response.getBody().getOwnerId());
    }

    @Test
    void updateDoc_bumpsVersionAndSnapshots() {
        Document existing = doc("Welcome", me);
        existing.setVersion(2L);
        when(repository.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(repository.save(any(Document.class))).thenAnswer(inv -> inv.getArgument(0));
        Document update = new Document();
        update.setContent("new text");

        var response = controller.updateDoc(existing.getId(), update, me.toString());

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(3L, response.getBody().getVersion());
        verify(jdbc).update(contains("INSERT INTO document_versions"),
                any(), any(), any(), any(), any());
    }

    @Test
    void updateDoc_claimsUnownedDocument() {
        Document existing = doc("Old Doc", null);
        when(repository.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(repository.save(any(Document.class))).thenAnswer(inv -> inv.getArgument(0));
        Document update = new Document();
        update.setContent("claimed");

        var response = controller.updateDoc(existing.getId(), update, me.toString());

        assertEquals(me, response.getBody().getOwnerId());
    }

    @Test
    void listDocuments_hidesOtherUsersDocuments() {
        when(repository.findAll()).thenReturn(List.of(
                doc("Mine", me),
                doc("Theirs", other),
                doc("Unowned", null)));

        List<Map<String, Object>> result = controller.listDocuments(me.toString());

        assertEquals(2, result.size());
        assertTrue(result.stream().noneMatch(d -> d.get("title").equals("Theirs")));
    }
}
