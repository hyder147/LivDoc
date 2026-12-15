package com.livedoc;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/run")
@CrossOrigin(origins = "http://localhost:5173")
public class RunController {

    public record RunRequest(String language, String code) {}

    @PostMapping
    public ResponseEntity<Map<String, Object>> run(@RequestBody RunRequest request) {
        List<String> command;
        String lang = request.language() == null ? "" : request.language();
        switch (lang) {
            case "python" -> command = List.of("docker", "run", "--rm", "-i",
                    "--network", "none", "--memory", "256m", "--cpus", "1", "--pids-limit", "64",
                    "python:3.12-slim", "python3", "-");
            case "javascript" -> command = List.of("docker", "run", "--rm", "-i",
                    "--network", "none", "--memory", "256m", "--cpus", "1", "--pids-limit", "64",
                    "node:22-slim", "node", "-");
            case "java" -> {
                String fileClass = "Main";
                Matcher pub = Pattern.compile("public\\s+class\\s+(\\w+)").matcher(request.code());
                if (pub.find()) fileClass = pub.group(1);
                String runClass = fileClass;
                int mainIndex = request.code().indexOf("static void main");
                if (mainIndex >= 0) {
                    Matcher cls = Pattern.compile("(?:public\\s+)?class\\s+(\\w+)")
                            .matcher(request.code().substring(0, mainIndex));
                    while (cls.find()) runClass = cls.group(1);
                }
                String script = "cat > " + fileClass + ".java && javac " + fileClass + ".java && java " + runClass;
                command = List.of("docker", "run", "--rm", "-i",
                        "--network", "none", "--memory", "512m", "--cpus", "1", "--pids-limit", "128",
                        "eclipse-temurin:21-jdk", "sh", "-c", script);
            }
            default -> {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Run supports Java, Python, JavaScript for now"));
            }
        }

        long start = System.currentTimeMillis();
        try {
            Process process = new ProcessBuilder(command)
                    .redirectErrorStream(true)
                    .start();
            process.getOutputStream().write(request.code().getBytes(StandardCharsets.UTF_8));
            process.getOutputStream().close();

            StringBuilder output = new StringBuilder();
            Thread reader = new Thread(() -> {
                try (InputStream in = process.getInputStream()) {
                    byte[] buffer = new byte[4096];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        if (output.length() < 20000) {
                            output.append(new String(buffer, 0, n, StandardCharsets.UTF_8));
                        }
                    }
                } catch (Exception ignored) {}
            });
            reader.start();

            boolean finished = process.waitFor(15, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                reader.join(1000);
                return ResponseEntity.ok(Map.of(
                        "output", output + "\n[Timed out after 15 seconds]",
                        "exitCode", -1,
                        "timeMs", System.currentTimeMillis() - start));
            }
            reader.join(2000);
            String out = output.toString();
            if (out.length() > 20000) out = out.substring(0, 20000) + "\n[output truncated]";
            return ResponseEntity.ok(Map.of(
                    "output", out.isBlank() ? "(no output)" : out,
                    "exitCode", process.exitValue(),
                    "timeMs", System.currentTimeMillis() - start));
        } catch (Exception e) {
            return ResponseEntity.ok(Map.of(
                    "output", "Run failed: " + e.getMessage() + " (is Docker running?)",
                    "exitCode", -1,
                    "timeMs", System.currentTimeMillis() - start));
        }
    }
}
