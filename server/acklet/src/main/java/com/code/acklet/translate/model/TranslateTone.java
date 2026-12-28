package com.code.acklet.translate.model;

import java.util.Locale;

/**
 * Desired translation tone.
 */
public enum TranslateTone {
    FORMAL("formal", "Use formal, professional register and polite honorifics where appropriate."),
    NEUTRAL("neutral", "Use clear, accurate, natural standard prose matching the source register."),
    CASUAL("casual", "Use natural, approachable, conversational phrasing without losing accuracy.");

    private final String id;
    private final String promptInstruction;

    TranslateTone(String id, String promptInstruction) {
        this.id = id;
        this.promptInstruction = promptInstruction;
    }

    public String getId() {
        return id;
    }

    public String getPromptInstruction() {
        return promptInstruction;
    }

    public static TranslateTone fromString(String raw) {
        if (raw == null || raw.isBlank()) {
            return NEUTRAL;
        }
        String norm = raw.trim().toLowerCase(Locale.ROOT);
        for (TranslateTone tone : values()) {
            if (tone.id.equals(norm)) {
                return tone;
            }
        }
        return NEUTRAL;
    }
}
