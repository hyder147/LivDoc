package com.livedoc;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/image")
@CrossOrigin(origins = "http://localhost:5173")
public class ImageEditController {

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(20))
            .build();

    public record EditRequest(String imageBase64, String mimeType, String prompt,
                              Integer width, Integer height) {}

    @PostMapping("/edit")
    public ResponseEntity<Map<String, Object>> edit(@RequestBody EditRequest req) {
        String accountId = System.getenv("CLOUDFLARE_ACCOUNT_ID");
        String apiToken = System.getenv("CLOUDFLARE_API_TOKEN");
        if (accountId == null || accountId.isBlank() || apiToken == null || apiToken.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN not set in .env. Add them and restart the backend."));
        }
        try {
            byte[] imageBytes = Base64.getDecoder().decode(req.imageBase64());
            String boundary = "----livedoc" + System.currentTimeMillis();
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            writeField(body, boundary, "prompt", req.prompt());
            writeField(body, boundary, "width", String.valueOf(req.width() == null ? 1024 : req.width()));
            writeField(body, boundary, "height", String.valueOf(req.height() == null ? 1024 : req.height()));
            body.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
            body.write(("Content-Disposition: form-data; name=\"input_image_0\"; filename=\"input.png\"\r\n")
                    .getBytes(StandardCharsets.UTF_8));
            body.write(("Content-Type: " + (req.mimeType() == null ? "image/png" : req.mimeType()) + "\r\n\r\n")
                    .getBytes(StandardCharsets.UTF_8));
            body.write(imageBytes);
            body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.cloudflare.com/client/v4/accounts/" + accountId
                            + "/ai/run/@cf/black-forest-labs/flux-2-dev"))
                    .header("Authorization", "Bearer " + apiToken)
                    .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                    .timeout(Duration.ofSeconds(120))
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                    .build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return ResponseEntity.status(502).body(Map.of(
                        "error", "Cloudflare AI error " + response.statusCode() + ": "
                                + response.body().substring(0, Math.min(500, response.body().length()))));
            }
            JsonNode root = mapper.readTree(response.body());
            JsonNode image = root.path("result").path("image");
            if (image.isMissingNode() || image.asText().isBlank()) {
                return ResponseEntity.status(502).body(Map.of(
                        "error", "Cloudflare returned no image: "
                                + response.body().substring(0, Math.min(300, response.body().length()))));
            }
            return ResponseEntity.ok(Map.of(
                    "imageBase64", image.asText(),
                    "mimeType", "image/png"));
        } catch (Exception e) {
            return ResponseEntity.status(502).body(Map.of("error", String.valueOf(e.getMessage())));
        }
    }

    private void writeField(ByteArrayOutputStream body, String boundary, String name, String value)
            throws Exception {
        body.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n")
                .getBytes(StandardCharsets.UTF_8));
        body.write(value.getBytes(StandardCharsets.UTF_8));
        body.write("\r\n".getBytes(StandardCharsets.UTF_8));
    }
}
