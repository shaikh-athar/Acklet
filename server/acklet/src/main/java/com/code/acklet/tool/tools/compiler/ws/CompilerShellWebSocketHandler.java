package com.code.acklet.tool.tools.compiler.ws;

import com.code.acklet.tool.tools.compiler.service.CompilerPackageService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.Map;
import java.util.stream.Collectors;

/**
 * Sandboxed shell WebSocket handler.
 * Never executes arbitrary shell commands on the host OS; provides safe deterministic
 * workspace commands and package catalog inspection.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class CompilerShellWebSocketHandler extends TextWebSocketHandler {

    private final ObjectMapper objectMapper;
    private final CompilerPackageService packageService;

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        send(session, Map.of(
            "type", "welcome",
            "output", "Acklet Sandbox Shell ready. Type 'help' to see available commands."
        ));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        JsonNode payload;
        try {
            payload = objectMapper.readTree(message.getPayload());
        } catch (Exception ex) {
            send(session, Map.of("type", "error", "output", "Invalid shell frame."));
            return;
        }

        String type = payload.path("type").asText("command");
        if ("ping".equals(type)) {
            send(session, Map.of("type", "pong"));
            return;
        }

        String languageId = payload.path("languageId").asText("python").trim().toLowerCase();
        String rawCommand = payload.path("command").asText("").trim();
        if (rawCommand.isEmpty()) {
            send(session, Map.of("type", "output", "output", ""));
            return;
        }

        String output = handleSafeCommand(rawCommand, languageId);
        send(session, Map.of("type", "output", "output", output));
    }

    public String handleSafeCommand(String rawCommand, String languageId) {
        String[] parts = rawCommand.split("\\s+");
        String cmd = parts[0].toLowerCase();

        return switch (cmd) {
            case "help" -> String.join("\n",
                "Available sandbox commands:",
                "  help                 Show this command reference",
                "  whoami               Show sandbox user identity",
                "  pwd                  Print current workspace path",
                "  packages             List whitelisted packages for active language",
                "  echo <text>          Echo text to terminal",
                "  date                 Show UTC server time",
                "  clear                Clear terminal screen",
                "Note: Host OS execution is disabled for security. Run code via the Run button."
            );
            case "whoami" -> "acklet";
            case "pwd" -> "/workspace/" + languageId;
            case "date" -> java.time.Instant.now().toString();
            case "echo" -> rawCommand.length() > 5 ? rawCommand.substring(5) : "";
            case "packages", "pip", "npm" -> {
                var list = packageService.listPackages(languageId);
                if (list.isEmpty()) {
                    yield "No whitelisted packages configured for " + languageId + ".";
                }
                yield "Whitelisted packages (" + languageId + "):\n" +
                    list.stream()
                        .map(p -> "  - " + p.getName() + "==" + p.getVersion() + "  " + p.getDescription())
                        .collect(Collectors.joining("\n"));
            }
            default -> "Command '" + cmd + "' is not enabled in the isolated preview shell. Type 'help' for supported commands.";
        };
    }

    private void send(WebSocketSession session, Map<String, Object> body) throws Exception {
        if (session.isOpen()) {
            session.sendMessage(new TextMessage(objectMapper.writeValueAsString(body)));
        }
    }
}
