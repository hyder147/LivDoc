package com.livedoc;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "http://localhost:5173")
public class AuthController {

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthController(JdbcTemplate jdbc, PasswordEncoder passwordEncoder, JwtService jwtService) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    public record AuthRequest(String email, String password, String name) {}

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody AuthRequest request) {
        if (request.email() == null || request.password() == null || request.password().length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("error", "Email and a password of 6+ characters required"));
        }
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id FROM users WHERE email = ?", request.email().toLowerCase());
        if (!existing.isEmpty()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Email already registered"));
        }
        UUID id = UUID.randomUUID();
        String name = request.name() == null || request.name().isBlank() ? "User" : request.name();
        jdbc.update("INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)",
                id, request.email().toLowerCase(), passwordEncoder.encode(request.password()), name);
        String token = jwtService.generateToken(id, request.email().toLowerCase(), name);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("token", token, "name", name, "email", request.email().toLowerCase()));
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody AuthRequest request) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, password_hash, name FROM users WHERE email = ?",
                request.email() == null ? "" : request.email().toLowerCase());
        if (rows.isEmpty() || !passwordEncoder.matches(request.password(),
                (String) rows.get(0).get("password_hash"))) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Wrong email or password"));
        }
        UUID id = (UUID) rows.get(0).get("id");
        String name = (String) rows.get(0).get("name");
        String token = jwtService.generateToken(id, request.email().toLowerCase(), name);
        return ResponseEntity.ok(Map.of("token", token, "name", name,
                "email", request.email().toLowerCase()));
    }
}
