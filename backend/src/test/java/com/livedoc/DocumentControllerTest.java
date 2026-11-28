package com.livedoc;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(DocumentController.class)
class DocumentControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private DocumentRepository repository;

    @Test
    void createDoc_returns201_withVersionZero() throws Exception {
        Document saved = new Document();
        saved.setId(UUID.randomUUID());
        saved.setTitle("Untitled");
        saved.setContent("");
        saved.setVersion(0L);
        when(repository.save(any(Document.class))).thenReturn(saved);

        mockMvc.perform(post("/api/docs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Untitled\",\"content\":\"\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.version").value(0));
    }

    @Test
    void getDoc_returns404_whenMissing() throws Exception {
        when(repository.findById(any(UUID.class))).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/docs/" + UUID.randomUUID()))
                .andExpect(status().isNotFound());
    }

    @Test
    void updateDoc_bumpsVersion() throws Exception {
        UUID id = UUID.randomUUID();
        Document existing = new Document();
        existing.setId(id);
        existing.setTitle("Welcome to LiveDoc");
        existing.setContent("old");
        existing.setVersion(2L);
        when(repository.findById(id)).thenReturn(Optional.of(existing));
        when(repository.save(any(Document.class))).thenAnswer(inv -> inv.getArgument(0));

        mockMvc.perform(put("/api/docs/" + id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"new\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(3));
    }
}
