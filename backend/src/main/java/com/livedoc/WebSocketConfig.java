package com.livedoc;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final LiveDocWebSocketHandler handler;
    private final TerminalWebSocketHandler terminalHandler;

    public WebSocketConfig(LiveDocWebSocketHandler handler,
                           TerminalWebSocketHandler terminalHandler) {
        this.handler = handler;
        this.terminalHandler = terminalHandler;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws")
                .setAllowedOrigins("http://localhost:5173");
        registry.addHandler(terminalHandler, "/ws/terminal")
                .setAllowedOrigins("http://localhost:5173");
    }
}
