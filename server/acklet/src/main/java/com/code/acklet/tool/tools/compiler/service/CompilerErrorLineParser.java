package com.code.acklet.tool.tools.compiler.service;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Extracts the first actionable source line number from compiler/runtime stderr output
 * for Python, JavaScript (Node), Java, C, and C++.
 */
public final class CompilerErrorLineParser {
    private CompilerErrorLineParser() {}

    private static final Pattern PYTHON_LINE = Pattern.compile("File \"[^\"]+\", line (\\d+)");
    private static final Pattern JS_LINE = Pattern.compile("(?m)(?:\\.(?:m|c)?js|\\bmain\\.js):(\\d+)(?::\\d+)?");
    private static final Pattern JAVA_LINE = Pattern.compile("(?m)\\.java:(\\d+):");
    private static final Pattern JAVA_STACK = Pattern.compile("\\([^)]+\\.java:(\\d+)\\)");
    private static final Pattern C_CPP_LINE = Pattern.compile("(?m)(?:\\.c|\\.cpp|\\.cc|\\.cxx|\\.h|\\.hpp):(\\d+):(?:\\d+:)?");

    public static Integer extractErrorLine(String languageId, String compileOutput, String stderr) {
        String combined = ((compileOutput == null ? "" : compileOutput) + "\n" + (stderr == null ? "" : stderr)).trim();
        if (combined.isEmpty()) {
            return null;
        }
        String lang = languageId == null ? "" : languageId.toLowerCase();
        return switch (lang) {
            case "python" -> findLastPositive(PYTHON_LINE, combined);
            case "javascript", "typescript" -> findFirstPositive(JS_LINE, combined);
            case "java" -> {
                Integer compileErr = findFirstPositive(JAVA_LINE, combined);
                yield compileErr != null ? compileErr : findFirstPositive(JAVA_STACK, combined);
            }
            case "c", "cpp" -> findFirstPositive(C_CPP_LINE, combined);
            default -> null;
        };
    }

    private static Integer findFirstPositive(Pattern pattern, String input) {
        Matcher m = pattern.matcher(input);
        while (m.find()) {
            Integer val = parsePositive(m.group(1));
            if (val != null) return val;
        }
        return null;
    }

    private static Integer findLastPositive(Pattern pattern, String input) {
        Matcher m = pattern.matcher(input);
        Integer last = null;
        while (m.find()) {
            Integer val = parsePositive(m.group(1));
            if (val != null) last = val;
        }
        return last;
    }

    private static Integer parsePositive(String raw) {
        try {
            int n = Integer.parseInt(raw);
            return n > 0 ? n : null;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }
}
