package com.livedoc;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.List;
import java.util.UUID;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class LiveDocWebSocketHandler extends TextWebSocketHandler {

    private final JdbcTemplate jdbc;
    private final JwtService jwtService;

    public LiveDocWebSocketHandler(JdbcTemplate jdbc, JwtService jwtService) {
        this.jdbc = jdbc;
        this.jwtService = jwtService;
    }

    private final ObjectMapper mapper = new ObjectMapper();
    // room name -> people inside that room
    private final Map<String, Set<WebSocketSession>> rooms = new ConcurrentHashMap<>();
    // person -> which room they are in (so we can remove them on disconnect)
    private final Map<String, String> sessionRoom = new ConcurrentHashMap<>();
    // person -> their name and color
    private final Map<String, String[]> sessionInfo = new ConcurrentHashMap<>();
    private final Map<String, String> sessionPermission = new ConcurrentHashMap<>();

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        System.out.println("WebSocket connected: " + session.getId());
        session.setBinaryMessageSizeLimit(1024 * 1024);
        session.setTextMessageSizeLimit(1024 * 1024);
        session.sendMessage(new TextMessage("hello from server"));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        JsonNode node = mapper.readTree(message.getPayload());
        String type = node.path("type").asText();
        if ("join".equals(type)) {
            String room = node.path("room").asText();
            String name = node.path("name").asText("Guest");
            String color = node.path("color").asText("#888888");
            String share = node.path("share").asText("");
            String token = node.path("token").asText("");
            String permission = resolveWsPermission(room, share, token);
            if (permission == null) {
                session.sendMessage(new TextMessage(
                        "{\"type\":\"error\",\"message\":\"No access to this document\"}"));
                System.out.println(name + " denied access to room " + room);
                return;
            }
            sessionPermission.put(session.getId(), permission);
            sessionInfo.put(session.getId(), new String[]{name, color});
            leaveRoom(session);
            String previousRoom = sessionRoom.get(session.getId());
            if (previousRoom != null && !previousRoom.equals(room)) {
                leaveRoom(session);
            }
            rooms.computeIfAbsent(room, r -> ConcurrentHashMap.newKeySet()).add(session);
            sessionRoom.put(session.getId(), room);
            System.out.println(name + " joined room " + room);
            broadcastPresence(room);
            sendStoredUpdates(session, room);
        } else if ("cursor".equals(type)) {
            relayCursor(session, node);
        } else if ("chat".equals(type)) {
            relayChat(session, node);
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        leaveRoom(session);
        sessionInfo.remove(session.getId());
        System.out.println("WebSocket disconnected: " + session.getId());
    }

    // pass one person's cursor position to everyone else in their room
    private void relayCursor(WebSocketSession sender, JsonNode node) {
        String room = sessionRoom.get(sender.getId());
        if (room == null) return;
        Set<WebSocketSession> members = rooms.get(room);
        if (members == null) return;
        String[] info = sessionInfo.getOrDefault(sender.getId(), new String[]{"Guest", "#888888"});
        ObjectNode msg = mapper.createObjectNode();
        msg.put("type", "cursor");
        msg.put("name", info[0]);
        msg.put("color", info[1]);
        msg.put("line", node.path("line").asInt(1));
        msg.put("column", node.path("column").asInt(1));
        String text;
        try {
            text = mapper.writeValueAsString(msg);
        } catch (Exception e) {
            return;
        }
        for (WebSocketSession member : members) {
            if (member.getId().equals(sender.getId())) continue;
            try {
                if (member.isOpen()) member.sendMessage(new TextMessage(text));
            } catch (Exception e) {
                System.out.println("Could not send to " + member.getId() + ": " + e.getMessage());
            }
        }
    }

    // pass a chat message to everyone else in the room
    private void relayChat(WebSocketSession sender, JsonNode node) {
        String room = sessionRoom.get(sender.getId());
        if (room == null) return;
        Set<WebSocketSession> members = rooms.get(room);
        if (members == null) return;
        String message = node.path("message").asText("").trim();
        if (message.isEmpty()) return;
        if (message.length() > 500) message = message.substring(0, 500);
        String[] info = sessionInfo.getOrDefault(sender.getId(), new String[]{"Guest", "#888888"});
        ObjectNode msg = mapper.createObjectNode();
        msg.put("type", "chat");
        msg.put("name", info[0]);
        msg.put("color", info[1]);
        msg.put("message", message);
        msg.put("ts", System.currentTimeMillis());
        String text;
        try {
            text = mapper.writeValueAsString(msg);
        } catch (Exception e) {
            return;
        }
        for (WebSocketSession member : members) {
            if (member.getId().equals(sender.getId())) continue;
            try {
                if (member.isOpen()) member.sendMessage(new TextMessage(text));
            } catch (Exception e) {
                System.out.println("Could not send chat to " + member.getId() + ": " + e.getMessage());
            }
        }
    }

    // a typing update arrived: remember it, pass it to everyone else in the room
    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        if ("view".equals(sessionPermission.get(session.getId()))) {
            return; // view-only: typing updates dropped server-side
        }
        String room = sessionRoom.get(session.getId());
        if (room == null) return;
        byte[] bytes = new byte[message.getPayload().remaining()];
        message.getPayload().get(bytes);
        persistUpdate(room, bytes);
        Set<WebSocketSession> members = rooms.get(room);
        if (members == null) return;
        for (WebSocketSession member : members) {
            if (member.getId().equals(session.getId())) continue;
            try {
                if (member.isOpen()) member.sendMessage(new BinaryMessage(bytes));
            } catch (Exception e) {
                System.out.println("Could not send update to " + member.getId() + ": " + e.getMessage());
            }
        }
    }

    // a late joiner gets the whole story so their copy catches up
    private void sendStoredUpdates(WebSocketSession session, String room) {
        List<byte[]> updates = loadUpdates(room);
        int count = updates.size();
        for (byte[] update : updates) {
            try {
                if (session.isOpen()) session.sendMessage(new BinaryMessage(update));
            } catch (Exception e) {
                System.out.println("Could not replay update to " + session.getId() + ": " + e.getMessage());
                return;
            }
        }
        try {
            if (session.isOpen()) {
                session.sendMessage(new TextMessage(
                    "{\"type\":\"sync-complete\",\"updates\":" + count + "}"));
            }
        } catch (Exception e) {
            System.out.println("Could not send sync-complete to " + session.getId());
        }
    }

    // write one typing update into the database
    private void persistUpdate(String room, byte[] bytes) {
        try {
            UUID documentId = UUID.fromString(room);
            jdbc.update("INSERT INTO document_updates (document_id, update_data) VALUES (?, ?)",
                    documentId, bytes);
        } catch (Exception e) {
            System.out.println("Could not persist update for room " + room + ": " + e.getMessage());
        }
    }

    // read all typing updates for a document, oldest first
    private List<byte[]> loadUpdates(String room) {
        try {
            UUID documentId = UUID.fromString(room);
            return jdbc.query(
                "SELECT update_data FROM document_updates WHERE document_id = ? ORDER BY id",
                (rs, rowNum) -> rs.getBytes(1), documentId);
        } catch (Exception e) {
            System.out.println("Could not load updates for room " + room + ": " + e.getMessage());
            return List.of();
        }
    }

    private String resolveWsPermission(String room, String share, String token) {
        UUID documentId;
        try {
            documentId = UUID.fromString(room);
        } catch (Exception e) {
            return "edit"; // non-document room (tests)
        }
        try {
            var rows = jdbc.queryForList("SELECT owner_id FROM documents WHERE id = ?", documentId);
            if (rows.isEmpty()) return null;
            Object owner = rows.get(0).get("owner_id");
            if (owner == null) return "edit"; // unowned legacy document
            UUID ownerId = (UUID) owner;
            if (token != null && !token.isBlank()) {
                try {
                    String subject = jwtService.parse(token).getSubject();
                    if (ownerId.toString().equals(subject)) return "owner";
                } catch (Exception ignored) {}
            }
            if (share != null && !share.isBlank()) {
                var shareRows = jdbc.queryForList(
                        "SELECT permission FROM document_shares WHERE document_id = ? AND token = ?",
                        documentId, share);
                if (!shareRows.isEmpty()) {
                    return (String) shareRows.get(0).get("permission");
                }
            }
            return null;
        } catch (Exception e) {
            System.out.println("Permission check failed for room " + room + ": " + e.getMessage());
            return null;
        }
    }

    private void leaveRoom(WebSocketSession session) {
        String room = sessionRoom.remove(session.getId());
        sessionPermission.remove(session.getId());
        if (room != null) {
            Set<WebSocketSession> members = rooms.get(room);
            if (members != null) {
                members.remove(session);
                if (members.isEmpty()) {
                    rooms.remove(room);
                } else {
                    broadcastPresence(room);
                }
            }
        }
    }

    // tell everyone in the room who is here now
    private void broadcastPresence(String room) {
        Set<WebSocketSession> members = rooms.get(room);
        if (members == null) return;
        ObjectNode msg = mapper.createObjectNode();
        msg.put("type", "presence");
        msg.put("room", room);
        msg.put("count", members.size());
        ArrayNode people = msg.putArray("people");
        for (WebSocketSession member : members) {
            String[] info = sessionInfo.getOrDefault(member.getId(), new String[]{"Guest", "#888888"});
            ObjectNode person = people.addObject();
            person.put("name", info[0]);
            person.put("color", info[1]);
        }
        String text;
        try {
            text = mapper.writeValueAsString(msg);
        } catch (Exception e) {
            System.out.println("Could not build presence message: " + e.getMessage());
            return;
        }
        for (WebSocketSession member : members) {
            try {
                if (member.isOpen()) member.sendMessage(new TextMessage(text));
            } catch (Exception e) {
                System.out.println("Could not send to " + member.getId() + ": " + e.getMessage());
            }
        }
    }
}
