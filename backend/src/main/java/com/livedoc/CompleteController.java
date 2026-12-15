package com.livedoc;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
@CrossOrigin(origins = "http://localhost:5173")
public class CompleteController {

    public record CompleteRequest(String prefix, String suffix, String language) {}

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    @PostMapping("/complete")
    public ResponseEntity<Map<String, String>> complete(@RequestBody CompleteRequest request) {
        try {
            String prefix = request.prefix() == null ? "" : request.prefix();
            String suffix = request.suffix() == null ? "" : request.suffix();
            if (prefix.length() > 4000) prefix = prefix.substring(prefix.length() - 4000);
            if (suffix.length() > 1000) suffix = suffix.substring(0, 1000);

            Map<String, Object> payload = Map.of(
                    "model", "qwen2.5-coder:3b",
                    "prompt", prefix,
                    "suffix", suffix,
                    "stream", false,
                    "options", Map.of(
                            "num_predict", 80,
                            "temperature", 0.2,
                            "stop", java.util.List.of("\n\n\n")
                    )
            );

            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(URI.create("http://localhost:11434/api/generate"))
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(30))
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload)))
                    .build();

            HttpResponse<String> response = client.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            JsonNode node = mapper.readTree(response.body());
            String completion = node.path("response").asText("");
            completion = completion.replaceAll("^```[a-zA-Z]*\\n?", "").replaceAll("```\\s*$", "");
            return ResponseEntity.ok(Map.of("completion", completion));
        } catch (Exception e) {
            return ResponseEntity.ok(Map.of("completion", ""));
        }
    }
}
