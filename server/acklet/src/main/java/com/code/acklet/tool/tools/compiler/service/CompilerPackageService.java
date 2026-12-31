package com.code.acklet.tool.tools.compiler.service;

import com.code.acklet.tool.tools.compiler.dto.CompilerModels.PackageDto;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.PackageInstallResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;

@Slf4j
@Service
public class CompilerPackageService {

    private static final List<PackageDto> DEFAULT_PACKAGES = List.of(
        new PackageDto("py-numpy", "python", "numpy", "2.1.3", "Numerical arrays, linear algebra, and math utilities", true),
        new PackageDto("py-pandas", "python", "pandas", "2.2.3", "Data frames, CSV parsing, and tabular analysis", true),
        new PackageDto("py-scipy", "python", "scipy", "1.14.1", "Scientific computing, stats, and optimization", true),
        new PackageDto("py-requests", "python", "requests", "2.32.3", "HTTP client utilities (offline docs/mocking in sandbox)", true),
        new PackageDto("py-sympy", "python", "sympy", "1.13.3", "Symbolic mathematics and equation solving", true),
        new PackageDto("js-lodash", "javascript", "lodash", "4.17.21", "Collection, array, and object helper utilities", true),
        new PackageDto("js-dayjs", "javascript", "dayjs", "1.11.13", "Lightweight date parsing and formatting", true),
        new PackageDto("js-zod", "javascript", "zod", "3.24.1", "Runtime schema declaration and validation", true),
        new PackageDto("js-uuid", "javascript", "uuid", "11.0.3", "RFC-compliant UUID generation", true),
        new PackageDto("java-gson", "java", "gson", "2.11.0", "JSON serialization and deserialization library", true),
        new PackageDto("java-jackson", "java", "jackson-databind", "2.18.2", "Fast JSON data-binding for Java objects", true),
        new PackageDto("cpp-fmt", "cpp", "fmt", "11.0.2", "Modern type-safe string formatting library", true),
        new PackageDto("cpp-nlohmann", "cpp", "nlohmann-json", "3.11.3", "Header-only JSON library for modern C++", true)
    );

    private final JdbcTemplate jdbcTemplate;

    @Autowired
    public CompilerPackageService(@Autowired(required = false) JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public List<PackageDto> listPackages(String languageId) {
        String lang = languageId == null ? "" : languageId.trim().toLowerCase(Locale.ROOT);
        List<PackageDto> catalog = loadCatalog();
        if (lang.isEmpty()) {
            return catalog;
        }
        return catalog.stream()
            .filter(p -> p.getLanguageId().equalsIgnoreCase(lang))
            .toList();
    }

    public PackageInstallResponse installWhitelistedPackage(String languageId, String packageName) {
        String lang = languageId == null ? "" : languageId.trim().toLowerCase(Locale.ROOT);
        String name = packageName == null ? "" : packageName.trim().toLowerCase(Locale.ROOT);

        PackageDto pkg = loadCatalog().stream()
            .filter(p -> p.getLanguageId().equalsIgnoreCase(lang)
                && p.getName().equalsIgnoreCase(name)
                && p.isEnabled())
            .findFirst()
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Package '" + name + "' is not on the approved whitelist for " + lang + "."
            ));

        return PackageInstallResponse.builder()
            .packageId(pkg.getId())
            .languageId(pkg.getLanguageId())
            .name(pkg.getName())
            .version(pkg.getVersion())
            .installed(true)
            .message(pkg.getName() + "@" + pkg.getVersion() + " enabled for this sandbox session.")
            .build();
    }

    private List<PackageDto> loadCatalog() {
        if (jdbcTemplate != null) {
            try {
                List<PackageDto> rows = jdbcTemplate.query(
                    """
                    SELECT id, language_id, name, version, description, enabled
                    FROM compiler_packages
                    WHERE enabled = TRUE
                    ORDER BY language_id, name
                    """,
                    (rs, rowNum) -> new PackageDto(
                        rs.getString("id"),
                        rs.getString("language_id"),
                        rs.getString("name"),
                        rs.getString("version"),
                        rs.getString("description"),
                        rs.getBoolean("enabled")
                    )
                );
                if (!rows.isEmpty()) return rows;
            } catch (Exception ex) {
                log.debug("[CompilerPackage] Using default whitelist: {}", ex.getMessage());
            }
        }
        return DEFAULT_PACKAGES;
    }
}
