package com.code.acklet.converter;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Utility for packaging converted output files into a single ZIP archive.
 */
@Slf4j
@Component
public class ZipPacker {

    /**
     * Packages all ready files in a batch job into a target zip file path.
     */
    public Path packageZip(Path targetZip, List<FileJobItem> files) throws IOException {
        if (targetZip.getParent() != null) {
            Files.createDirectories(targetZip.getParent());
        }

        java.util.Set<String> usedNames = new java.util.HashSet<>();

        try (ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(targetZip)))) {
            for (FileJobItem file : files) {
                if ((file.getStatus() == ConversionStatus.COMPLETED || file.getStatus() == ConversionStatus.DONE)
                        && file.getOutputPath() != null && Files.exists(file.getOutputPath())) {
                    String rawEntryName = file.getSanitizedFileName();
                    if (rawEntryName == null || rawEntryName.isBlank()) {
                        rawEntryName = "converted-" + file.getFileId() + "." + file.getTargetFormat();
                    }
                    rawEntryName = rawEntryName.replaceFirst("^(out|in)-[a-zA-Z0-9]+-", "");

                    String base = rawEntryName.contains(".") ? rawEntryName.substring(0, rawEntryName.lastIndexOf('.')) : rawEntryName;
                    String ext = rawEntryName.contains(".") ? rawEntryName.substring(rawEntryName.lastIndexOf('.')) : "";
                    String candidate = rawEntryName;
                    int count = 2;
                    while (usedNames.contains(candidate.toLowerCase(java.util.Locale.ROOT))) {
                        candidate = base + " (" + count + ")" + ext;
                        count++;
                    }
                    usedNames.add(candidate.toLowerCase(java.util.Locale.ROOT));

                    ZipEntry zipEntry = new ZipEntry(candidate);
                    zos.putNextEntry(zipEntry);
                    try (InputStream is = Files.newInputStream(file.getOutputPath())) {
                        is.transferTo(zos);
                    }
                    zos.closeEntry();
                }
            }
        }
        return targetZip;
    }
}

