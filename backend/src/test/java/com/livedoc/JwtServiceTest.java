package com.livedoc;

import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class JwtServiceTest {

    private final JwtService jwtService = new JwtService();

    @Test
    void token_roundTrip_keepsIdentity() {
        UUID userId = UUID.randomUUID();
        String token = jwtService.generateToken(userId, "haider@test.com", "Haider");

        Claims claims = jwtService.parse(token);

        assertEquals(userId.toString(), claims.getSubject());
        assertEquals("haider@test.com", claims.get("email"));
        assertEquals("Haider", claims.get("name"));
    }

    @Test
    void token_tampered_isRejected() {
        String token = jwtService.generateToken(UUID.randomUUID(), "a@b.com", "A");
        String tampered = token.substring(0, token.length() - 2) + "xx";

        assertThrows(Exception.class, () -> jwtService.parse(tampered));
    }
}
