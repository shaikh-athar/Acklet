package com.code.acklet.converter.engine.doc;

import com.code.acklet.converter.engine.doc.StructuredDocument.*;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.util.LittleEndian;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure-Java Word 97-2003 binary OLE2 (.doc) parser reading FIB, piece table (CLX),
 * StyleSheet (STSH), CHPX/PAPX FKPs, list formats (PlfLst/PlcfLfo), hyperlinks (\x13..\x14..\x15),
 * tables (\u0007 + TTP), floating/inline shapes (PlcfSpa + DggInfo Escher FBSE/Sp/OPT + PICF),
 * and embedded EMF/WMF/PNG/JPEG/BMP/GIF/TIFF/DIB images directly into {@link StructuredDocument}.
 */
@Slf4j
public final class BinaryDocReader {

    private static final Pattern HYPERLINK_PATTERN = Pattern.compile("HYPERLINK\\s+\"([^\"]+)\"|HYPERLINK\\s+(\\S+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern HEADING_STYLE_PATTERN = Pattern.compile("(?:heading|titre|überschrift|encabezado)\\s*([1-6])", Pattern.CASE_INSENSITIVE);

    private static final String[] ICO_PALETTE = {
            null, "000000", "0000FF", "00FFFF", "00FF00", "FF00FF", "FF0000", "FFFF00",
            "FFFFFF", "000080", "008080", "008000", "800080", "800000", "808000", "808080", "C0C0C0"
    };

    private BinaryDocReader() {}

    public static StructuredDocument parse(Path source, boolean keepImages) {
        try (InputStream is = Files.newInputStream(source);
             POIFSFileSystem fs = new POIFSFileSystem(is)) {
            var root = fs.getRoot();
            if (!root.hasEntry("WordDocument")) return null;

            byte[] wordDoc;
            try (InputStream wdis = fs.createDocumentInputStream("WordDocument")) {
                wordDoc = wdis.readAllBytes();
            }
            if (wordDoc.length < 512) return null;

            int flags = LittleEndian.getUShort(wordDoc, 0x000A);
            String tableName = ((flags & 0x0200) != 0) ? "1Table" : "0Table";
            byte[] tableBytes = new byte[0];
            if (root.hasEntry(tableName)) {
                try (InputStream tis = fs.createDocumentInputStream(tableName)) {
                    tableBytes = tis.readAllBytes();
                } catch (Exception ignored) {}
            }
            byte[] dataStream = new byte[0];
            if (root.hasEntry("Data")) {
                try (InputStream dis = fs.createDocumentInputStream("Data")) {
                    dataStream = dis.readAllBytes();
                } catch (Exception ignored) {}
            }

            int fcMin = LittleEndian.getInt(wordDoc, 0x0018);
            int fcMac = LittleEndian.getInt(wordDoc, 0x001C);
            int ccpText = wordDoc.length > 0x0050 ? LittleEndian.getInt(wordDoc, 0x004C) : 0;
            int fcStsh = wordDoc.length > 0x00AA ? LittleEndian.getInt(wordDoc, 0x00A2) : 0;
            int lcbStsh = wordDoc.length > 0x00AA ? LittleEndian.getInt(wordDoc, 0x00A6) : 0;
            int fcChp = wordDoc.length > 0x0102 ? LittleEndian.getInt(wordDoc, 0x00FA) : 0;
            int lcbChp = wordDoc.length > 0x0102 ? LittleEndian.getInt(wordDoc, 0x00FE) : 0;
            int fcPap = wordDoc.length > 0x010A ? LittleEndian.getInt(wordDoc, 0x0102) : 0;
            int lcbPap = wordDoc.length > 0x010A ? LittleEndian.getInt(wordDoc, 0x0106) : 0;
            int fcSttbFfn = wordDoc.length > 0x011A ? LittleEndian.getInt(wordDoc, 0x0112) : 0;
            int lcbSttbFfn = wordDoc.length > 0x011A ? LittleEndian.getInt(wordDoc, 0x0116) : 0;
            int fcClx = wordDoc.length > 0x01AA ? LittleEndian.getInt(wordDoc, 0x01A2) : 0;
            int lcbClx = wordDoc.length > 0x01AA ? LittleEndian.getInt(wordDoc, 0x01A6) : 0;
            int fcSpaMom = wordDoc.length > 0x01E2 ? LittleEndian.getInt(wordDoc, 0x01DA) : 0;
            int lcbSpaMom = wordDoc.length > 0x01E2 ? LittleEndian.getInt(wordDoc, 0x01DE) : 0;
            int fcPlfLst = wordDoc.length > 0x02EA ? LittleEndian.getInt(wordDoc, 0x02E2) : 0;
            int lcbPlfLst = wordDoc.length > 0x02EA ? LittleEndian.getInt(wordDoc, 0x02E6) : 0;
            int fcPlcfLfo = wordDoc.length > 0x02F2 ? LittleEndian.getInt(wordDoc, 0x02EA) : 0;
            int lcbPlcfLfo = wordDoc.length > 0x02F2 ? LittleEndian.getInt(wordDoc, 0x02EE) : 0;

            List<Piece> pieces = extractPieces(wordDoc, tableBytes, fcClx, lcbClx, fcMin, fcMac);
            if (pieces.isEmpty()) return null;

            int maxCp = ccpText > 0 ? Math.min(ccpText, totalCpLength(pieces)) : totalCpLength(pieces);
            if (maxCp <= 0) return null;

            Map<Integer, String> fontTable = parseFontTable(tableBytes, fcSttbFfn, lcbSttbFfn);
            Map<Integer, StyleDef> styles = parseStylesheet(tableBytes, fcStsh, lcbStsh);
            Map<Integer, Boolean> lfoBulletMap = parseListBulletMap(tableBytes, fcPlfLst, lcbPlfLst, fcPlcfLfo, lcbPlcfLfo);
            List<PapRange> papRanges = parsePapxRuns(wordDoc, tableBytes, fcPap, lcbPap);
            List<ChpRange> chpRanges = parseChpxRuns(wordDoc, tableBytes, fcChp, lcbChp);

            Set<String> emittedImageHashes = new HashSet<>();
            Map<Integer, AnchoredImage> spaImagesByCp = keepImages
                    ? extractSpaImages(wordDoc, tableBytes, fcSpaMom, lcbSpaMom)
                    : Map.of();

            List<DocBlock> blocks = assembleBlocks(
                    wordDoc, dataStream, pieces, maxCp, fontTable, styles, lfoBulletMap,
                    papRanges, chpRanges, spaImagesByCp, emittedImageHashes, keepImages
            );

            if (keepImages) {
                List<ImageBlock> extraOle = WordDocumentReader.extractOle2EmbeddedImages(source);
                for (ImageBlock extra : extraOle) {
                    if (extra != null && extra.imageBytes() != null
                            && emittedImageHashes.add(sha256Hex(extra.imageBytes()))) {
                        blocks.add(extra);
                    }
                }
            }

            StructuredDocument doc = new StructuredDocument(Metadata.EMPTY, blocks);
            return doc.hasContent() ? doc : null;
        } catch (Exception e) {
            log.debug("BinaryDocReader failed for {}: {}", source.getFileName(), e.getMessage());
            return null;
        }
    }

    // -------------------------------------------------------------------------
    // Piece Table & Character/Paragraph FKP Structures
    // -------------------------------------------------------------------------

    private record Piece(int cpStart, int cpEnd, int fcStart, boolean compressed) {}
    private record ChpRange(int fcStart, int fcEnd, byte[] grpprl) {}
    private record PapRange(int fcStart, int fcEnd, int istd, byte[] grpprl) {}
    private record AnchoredImage(ImageBlock image, int spid) {}

    private static final class StyleDef {
        String name = "";
        int sti;
        int istdBase = 4095;
        int sgc = 1;
        byte[] papxSprms = new byte[0];
        byte[] chpxSprms = new byte[0];
    }

    private static final class CharStyleState {
        boolean bold;
        boolean italic;
        boolean underline;
        boolean strike;
        float fontSizePt = StructuredDocument.BASE_FONT_SIZE;
        String colorHex;
        String highlightHex;
        int ftc = -1;
        String fontFamily;
        boolean fSpec;
        int picLocation = -1;

        CharStyleState copy() {
            CharStyleState c = new CharStyleState();
            c.bold = bold;
            c.italic = italic;
            c.underline = underline;
            c.strike = strike;
            c.fontSizePt = fontSizePt;
            c.colorHex = colorHex;
            c.highlightHex = highlightHex;
            c.ftc = ftc;
            c.fontFamily = fontFamily;
            c.fSpec = fSpec;
            c.picLocation = picLocation;
            return c;
        }
    }

    private static final class ParaProps {
        int headingLevel;
        String align = "left";
        boolean inTable;
        boolean ttp;
        int ilfo;
        int ilvl;
        List<Double> colWidths = List.of();
    }

    private static Map<Integer, String> parseFontTable(byte[] t1, int fc, int lcb) {
        Map<Integer, String> fonts = new HashMap<>();
        if (lcb < 8 || fc < 0 || fc + lcb > t1.length) return fonts;
        try {
            int limit = fc + lcb;
            int cData = LittleEndian.getUShort(t1, fc);
            int pos = fc + 4; // cData (2) + cbExtra (2)
            for (int idx = 0; idx < cData && pos + 1 <= limit; idx++) {
                int cbFfnM1 = t1[pos] & 0xFF;
                int entryEnd = pos + 1 + cbFfnM1;
                if (entryEnd > limit || cbFfnM1 < 41) {
                    pos = Math.min(limit, entryEnd);
                    continue;
                }
                int nameStart = pos + 40;
                StringBuilder sb = new StringBuilder();
                for (int p = nameStart; p + 1 < entryEnd; p += 2) {
                    char ch = (char) LittleEndian.getUShort(t1, p);
                    if (ch == 0) break;
                    sb.append(ch);
                }
                String clean = StructuredDocument.sanitizeFontFamily(sb.toString());
                if (clean != null) {
                    fonts.put(idx, clean);
                }
                pos = entryEnd;
            }
        } catch (Exception ignored) {}
        return fonts;
    }

    private static List<Piece> extractPieces(byte[] wordDoc, byte[] tableBytes, int fcClx, int lcbClx, int fcMin, int fcMac) {
        List<Piece> pieces = new ArrayList<>();
        if (lcbClx > 0 && fcClx >= 0 && fcClx + lcbClx <= tableBytes.length) {
            int pos = fcClx;
            int end = fcClx + lcbClx;
            while (pos < end && tableBytes[pos] == 1) {
                if (pos + 3 > end) break;
                int grpprlLen = LittleEndian.getUShort(tableBytes, pos + 1);
                pos += 3 + grpprlLen;
            }
            if (pos + 5 <= end && tableBytes[pos] == 2) {
                int pcdtSize = LittleEndian.getInt(tableBytes, pos + 1);
                int plcStart = pos + 5;
                if (pcdtSize > 4 && plcStart + pcdtSize <= tableBytes.length) {
                    int n = (pcdtSize - 4) / 12;
                    if (n > 0) {
                        int[] cps = new int[n + 1];
                        for (int i = 0; i <= n; i++) {
                            cps[i] = LittleEndian.getInt(tableBytes, plcStart + i * 4);
                        }
                        int pcdBase = plcStart + (n + 1) * 4;
                        for (int i = 0; i < n; i++) {
                            int pcdOff = pcdBase + i * 8;
                            if (pcdOff + 8 > tableBytes.length) break;
                            int fcRaw = LittleEndian.getInt(tableBytes, pcdOff + 2);
                            boolean compressed = (fcRaw & 0x40000000) != 0;
                            int fc = fcRaw & ~0x40000000;
                            if (cps[i + 1] > cps[i]) {
                                pieces.add(new Piece(cps[i], cps[i + 1], fc, compressed));
                            }
                        }
                    }
                }
            }
        }
        if (pieces.isEmpty() && fcMin >= 0 && fcMac > fcMin && fcMac <= wordDoc.length) {
            pieces.add(new Piece(0, fcMac - fcMin, fcMin * 2, true));
        }
        return pieces;
    }

    private static int totalCpLength(List<Piece> pieces) {
        return pieces.isEmpty() ? 0 : pieces.get(pieces.size() - 1).cpEnd();
    }

    private static Map<Integer, StyleDef> parseStylesheet(byte[] t1, int fcStsh, int lcbStsh) {
        Map<Integer, StyleDef> map = new HashMap<>();
        if (lcbStsh < 6 || fcStsh < 0 || fcStsh + lcbStsh > t1.length) return map;
        try {
            int limit = fcStsh + lcbStsh;
            int cbStshi = LittleEndian.getUShort(t1, fcStsh);
            if (fcStsh + 6 > limit) return map;
            int cstd = LittleEndian.getUShort(t1, fcStsh + 2);
            int cbStdBase = LittleEndian.getUShort(t1, fcStsh + 4);
            int pos = fcStsh + 2 + cbStshi;
            for (int istd = 0; istd < cstd && pos + 2 <= limit; istd++) {
                int cbStd = LittleEndian.getUShort(t1, pos);
                pos += 2;
                if (cbStd == 0) continue;
                if (pos + cbStd > limit) break;
                int stdEnd = pos + cbStd;
                if (cbStd < Math.max(8, cbStdBase)) {
                    pos = stdEnd;
                    continue;
                }
                StyleDef def = new StyleDef();
                int stiFlags = LittleEndian.getUShort(t1, pos);
                int sgcBase = LittleEndian.getUShort(t1, pos + 2);
                int cupxNext = LittleEndian.getUShort(t1, pos + 4);
                def.sti = stiFlags & 0x0FFF;
                def.sgc = sgcBase & 0x000F;
                def.istdBase = (sgcBase >> 4) & 0x0FFF;
                int nUpx = cupxNext & 0x000F;

                int upxPos = pos + cbStdBase;
                if (upxPos + 2 <= stdEnd) {
                    int cchName = LittleEndian.getUShort(t1, upxPos);
                    upxPos += 2;
                    int nameBytes = cchName * 2;
                    if (upxPos + nameBytes + 2 <= stdEnd) {
                        def.name = new String(t1, upxPos, nameBytes, StandardCharsets.UTF_16LE);
                        upxPos += nameBytes + 2; // null terminator
                    }
                }
                if ((upxPos & 1) != 0) upxPos++;

                for (int u = 0; u < nUpx && upxPos + 2 <= stdEnd; u++) {
                    int cbUpx = LittleEndian.getUShort(t1, upxPos);
                    upxPos += 2;
                    if (cbUpx == 0 || upxPos + cbUpx > stdEnd) break;
                    if (def.sgc == 1) {
                        if (u == 0 && cbUpx >= 2) {
                            def.papxSprms = Arrays.copyOfRange(t1, upxPos + 2, upxPos + cbUpx);
                        } else if (u == 1) {
                            def.chpxSprms = Arrays.copyOfRange(t1, upxPos, upxPos + cbUpx);
                        }
                    } else if (def.sgc == 2 && u == 0) {
                        def.chpxSprms = Arrays.copyOfRange(t1, upxPos, upxPos + cbUpx);
                    }
                    upxPos += cbUpx;
                    if ((upxPos & 1) != 0) upxPos++;
                }
                map.put(istd, def);
                pos = stdEnd;
            }
        } catch (Exception ignored) {}
        return map;
    }

    /**
     * Maps 1-based ilfo list override IDs to whether they render as unordered bullets (true) vs ordered numbers (false),
     * or null/absent when LVL nfc == 0xFF (non-visible outline numbering, e.g., Heading 1).
     */
    private static Map<Integer, Boolean> parseListBulletMap(byte[] t1, int fcLst, int lcbLst, int fcLfo, int lcbLfo) {
        Map<Integer, Boolean> ilfoMap = new HashMap<>();
        if (lcbLst <= 2 || lcbLfo <= 4 || fcLst < 0 || fcLfo < 0) return ilfoMap;
        if (fcLst + lcbLst > t1.length || fcLfo + lcbLfo > t1.length) return ilfoMap;
        try {
            int clst = LittleEndian.getUShort(t1, fcLst);
            int lstfStart = fcLst + 2;
            int lvlsStart = lstfStart + clst * 28;
            if (lvlsStart > t1.length) return ilfoMap;

            Map<Integer, Integer> lsidFirstNfc = new HashMap<>();
            int lvlCursor = lvlsStart;
            int lstLimit = fcLst + lcbLst;
            // Notice LVL records can sit immediately after LFO in Word97 when lcbLst only covers LSTF entries!
            int lvlScanLimit = Math.max(lstLimit, Math.min(t1.length, fcClxSafeLimit(fcLfo, lcbLfo, lstLimit)));

            List<Integer> lsids = new ArrayList<>();
            List<Integer> levelCounts = new ArrayList<>();
            for (int i = 0; i < clst && lstfStart + (i + 1) * 28 <= t1.length; i++) {
                int lsid = LittleEndian.getInt(t1, lstfStart + i * 28);
                boolean simple = (t1[lstfStart + i * 28 + 26] & 1) != 0;
                lsids.add(lsid);
                levelCounts.add(simple ? 1 : 9);
            }
            for (int i = 0; i < lsids.size(); i++) {
                int nLvls = levelCounts.get(i);
                for (int lv = 0; lv < nLvls && lvlCursor + 28 <= lvlScanLimit; lv++) {
                    int nfc = t1[lvlCursor + 4] & 0xFF;
                    int cbChpx = t1[lvlCursor + 24] & 0xFF;
                    int cbPapx = t1[lvlCursor + 25] & 0xFF;
                    if (lv == 0) {
                        lsidFirstNfc.put(lsids.get(i), nfc);
                    }
                    lvlCursor += 28 + cbPapx + cbChpx;
                    if (lvlCursor + 2 <= lvlScanLimit) {
                        int xstLen = LittleEndian.getUShort(t1, lvlCursor);
                        lvlCursor += 2 + xstLen * 2;
                    }
                }
            }

            int clfo = LittleEndian.getInt(t1, fcLfo);
            for (int i = 0; i < clfo && fcLfo + 4 + (i + 1) * 16 <= fcLfo + lcbLfo; i++) {
                int lsid = LittleEndian.getInt(t1, fcLfo + 4 + i * 16);
                Integer nfc = lsidFirstNfc.get(lsid);
                if (nfc != null && nfc != 0xFF) {
                    ilfoMap.put(i + 1, nfc == 23);
                }
            }
        } catch (Exception ignored) {}
        return ilfoMap;
    }

    private static int fcClxSafeLimit(int fcLfo, int lcbLfo, int lstLimit) {
        return Math.max(lstLimit, fcLfo);
    }

    private static List<ChpRange> parseChpxRuns(byte[] wd, byte[] t1, int fcPlc, int lcbPlc) {
        List<ChpRange> runs = new ArrayList<>();
        if (lcbPlc < 8 || fcPlc < 0 || fcPlc + lcbPlc > t1.length) return runs;
        int n = (lcbPlc - 4) / 8;
        int pnBase = fcPlc + (n + 1) * 4;
        for (int i = 0; i < n; i++) {
            int pn = LittleEndian.getInt(t1, pnBase + i * 4);
            int pgOff = pn * 512;
            if (pgOff < 0 || pgOff + 512 > wd.length) continue;
            int crun = wd[pgOff + 511] & 0xFF;
            if (crun == 0 || (crun + 1) * 4 + crun > 511) continue;
            int[] fcs = new int[crun + 1];
            for (int r = 0; r <= crun; r++) {
                fcs[r] = LittleEndian.getInt(wd, pgOff + r * 4);
            }
            int rgbBase = pgOff + (crun + 1) * 4;
            for (int r = 0; r < crun; r++) {
                int bOff = wd[rgbBase + r] & 0xFF;
                byte[] grpprl = new byte[0];
                if (bOff > 0 && pgOff + bOff * 2 < pgOff + 511) {
                    int cb = wd[pgOff + bOff * 2] & 0xFF;
                    int sStart = pgOff + bOff * 2 + 1;
                    int sEnd = Math.min(pgOff + 511, sStart + cb);
                    if (sEnd > sStart) {
                        grpprl = Arrays.copyOfRange(wd, sStart, sEnd);
                    }
                }
                runs.add(new ChpRange(fcs[r], fcs[r + 1], grpprl));
            }
        }
        return runs;
    }

    private static List<PapRange> parsePapxRuns(byte[] wd, byte[] t1, int fcPlc, int lcbPlc) {
        List<PapRange> runs = new ArrayList<>();
        if (lcbPlc < 8 || fcPlc < 0 || fcPlc + lcbPlc > t1.length) return runs;
        int n = (lcbPlc - 4) / 8;
        int pnBase = fcPlc + (n + 1) * 4;
        for (int i = 0; i < n; i++) {
            int pn = LittleEndian.getInt(t1, pnBase + i * 4);
            int pgOff = pn * 512;
            if (pgOff < 0 || pgOff + 512 > wd.length) continue;
            int crun = wd[pgOff + 511] & 0xFF;
            if (crun == 0 || (crun + 1) * 4 + crun * 13 > 511) continue;
            int[] fcs = new int[crun + 1];
            for (int r = 0; r <= crun; r++) {
                fcs[r] = LittleEndian.getInt(wd, pgOff + r * 4);
            }
            int bxBase = pgOff + (crun + 1) * 4;
            for (int r = 0; r < crun; r++) {
                int bOff = wd[bxBase + r * 13] & 0xFF;
                int istd = 0;
                byte[] sprms = new byte[0];
                if (bOff > 0 && pgOff + bOff * 2 + 2 < pgOff + 511) {
                    int pStart = pgOff + bOff * 2;
                    int cw = wd[pStart] & 0xFF;
                    int dataStart;
                    int dataLen;
                    if (cw == 0 && pStart + 2 < pgOff + 511) {
                        int cw2 = wd[pStart + 1] & 0xFF;
                        dataStart = pStart + 2;
                        dataLen = Math.min(cw2 * 2, (pgOff + 511) - dataStart);
                    } else {
                        dataStart = pStart + 1;
                        dataLen = Math.min(cw * 2 - 1, (pgOff + 511) - dataStart);
                    }
                    if (dataLen >= 2 && dataStart + dataLen <= wd.length) {
                        istd = LittleEndian.getUShort(wd, dataStart);
                        if (dataLen > 2) {
                            sprms = Arrays.copyOfRange(wd, dataStart + 2, dataStart + dataLen);
                        }
                    }
                }
                runs.add(new PapRange(fcs[r], fcs[r + 1], istd, sprms));
            }
        }
        return runs;
    }

    // -------------------------------------------------------------------------
    // Escher DggInfo + PlcfSpaMom Shape Anchor Extraction
    // -------------------------------------------------------------------------

    private static Map<Integer, AnchoredImage> extractSpaImages(byte[] wd, byte[] t1, int fcSpaMom, int lcbSpaMom) {
        Map<Integer, AnchoredImage> out = new LinkedHashMap<>();
        if (lcbSpaMom < 34 || fcSpaMom < 0 || fcSpaMom + lcbSpaMom > t1.length) return out;
        try {
            List<Integer> fbseOffsets = new ArrayList<>();
            Map<Integer, Integer> spidToPib = new HashMap<>();

            // Scan 1Table for Escher DggContainer/FBSE and DgContainer Sp/OPT records
            for (int i = 0; i <= t1.length - 8; i++) {
                int vi = LittleEndian.getUShort(t1, i);
                int rt = LittleEndian.getUShort(t1, i + 2);
                int rl = LittleEndian.getInt(t1, i + 4);
                if (rl < 0 || i + 8 + rl > t1.length) continue;

                if (rt == 0xF007 && rl >= 36) { // FBSE
                    int foDelay = LittleEndian.getInt(t1, i + 8 + 28);
                    fbseOffsets.add(foDelay);
                } else if (rt == 0xF004 && (vi & 0x0F) == 0x0F) { // SpContainer
                    int curSpid = -1;
                    int curPib = -1;
                    int p = i + 8;
                    int end = i + 8 + rl;
                    while (p + 8 <= end) {
                        int cVi = LittleEndian.getUShort(t1, p);
                        int cRt = LittleEndian.getUShort(t1, p + 2);
                        int cRl = LittleEndian.getInt(t1, p + 4);
                        if (cRl < 0 || p + 8 + cRl > end) break;
                        if (cRt == 0xF00A && cRl >= 8) {
                            curSpid = LittleEndian.getInt(t1, p + 8);
                        } else if (cRt == 0xF00B) {
                            int nProps = cVi >> 4;
                            for (int k = 0; k < nProps && p + 8 + (k + 1) * 6 <= p + 8 + cRl; k++) {
                                int pid = LittleEndian.getUShort(t1, p + 8 + k * 6);
                                int val = LittleEndian.getInt(t1, p + 8 + k * 6 + 2);
                                if ((pid & 0x3FFF) == 0x0104 && val > 0) {
                                    curPib = val;
                                }
                            }
                        }
                        p += 8 + cRl;
                    }
                    if (curSpid > 0 && curPib > 0) {
                        spidToPib.put(curSpid, curPib);
                    }
                }
            }

            List<ImageBlock> blips = new ArrayList<>();
            for (int foDelay : fbseOffsets) {
                blips.add(decodeEscherBlipAtOffset(wd, foDelay));
            }

            int nSpa = (lcbSpaMom - 4) / 30;
            int[] spaCps = new int[nSpa];
            for (int i = 0; i < nSpa; i++) {
                spaCps[i] = LittleEndian.getInt(t1, fcSpaMom + i * 4);
            }
            int spaStructBase = fcSpaMom + (nSpa + 1) * 4;
            for (int i = 0; i < nSpa; i++) {
                int sOff = spaStructBase + i * 26;
                if (sOff + 26 > fcSpaMom + lcbSpaMom) break;
                int spid = LittleEndian.getInt(t1, sOff);
                int xaLeft = LittleEndian.getInt(t1, sOff + 4);
                int yaTop = LittleEndian.getInt(t1, sOff + 8);
                int xaRight = LittleEndian.getInt(t1, sOff + 12);
                int yaBottom = LittleEndian.getInt(t1, sOff + 16);
                double widthPt = Math.max(0, (xaRight - xaLeft) / 20.0);
                double heightPt = Math.max(0, (yaBottom - yaTop) / 20.0);

                Integer pib = spidToPib.get(spid);
                ImageBlock base = (pib != null && pib >= 1 && pib <= blips.size()) ? blips.get(pib - 1) : null;
                if (base == null && i < blips.size()) {
                    base = blips.get(i);
                }
                if (base != null) {
                    ImageBlock sized = (widthPt > 8 && heightPt > 8)
                            ? new ImageBlock(base.imageBytes(), base.mimeType(), widthPt, heightPt, "center", base.altText())
                            : base;
                    out.put(spaCps[i], new AnchoredImage(sized, spid));
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    public static ImageBlock decodeEscherBlipAtOffset(byte[] stream, int offset) {
        if (offset < 0 || offset + 8 > stream.length) return null;
        int vi = LittleEndian.getUShort(stream, offset);
        int rt = LittleEndian.getUShort(stream, offset + 2);
        int rl = LittleEndian.getInt(stream, offset + 4);
        int inst = vi >> 4;
        // Word stores either FBSE+Blip or direct Blip at foDelay
        if (rt == 0xF007 && rl >= 36 && offset + 8 + 36 + 8 <= stream.length) {
            offset = offset + 8 + 36;
            vi = LittleEndian.getUShort(stream, offset);
            rt = LittleEndian.getUShort(stream, offset + 2);
            rl = LittleEndian.getInt(stream, offset + 4);
            inst = vi >> 4;
        }
        if (rl <= 16 || offset + 8 + rl > stream.length) return null;
        byte[] payload = Arrays.copyOfRange(stream, offset + 8, offset + 8 + rl);

        if (rt == 0xF01A) { // EMF
            byte[] emfBytes = EmfRasterizer.extractEmfFromEscherBlip(payload, inst);
            if (emfBytes != null) {
                double[] dims = EmfRasterizer.extractDimensionsPt(emfBytes);
                double w = dims != null ? dims[0] : 0;
                double h = dims != null ? dims[1] : 0;
                return StructuredDocument.buildNormalizedImage(emfBytes, "image/x-emf", w, h, "center", "Embedded chart or diagram");
            }
        } else if (rt == 0xF01D || rt == 0xF01E || rt == 0xF029) { // JPEG / PNG / TIFF
            int skip = (inst == 0x46B || inst == 0x6E1 || inst == 0x6E5) ? 33 : 17;
            if (skip < payload.length) {
                byte[] imgSlice = Arrays.copyOfRange(payload, skip, payload.length);
                String mime = rt == 0xF01D ? "image/jpeg" : (rt == 0xF01E ? "image/png" : "image/tiff");
                return StructuredDocument.buildNormalizedImage(imgSlice, mime, 0, 0, "center", "Embedded document image");
            }
        } else if (rt == 0xF01F) { // DIB
            int skip = (inst == 0x7A9) ? 33 : 17;
            if (skip + 40 < payload.length) {
                byte[] dibSlice = Arrays.copyOfRange(payload, skip, payload.length);
                return StructuredDocument.buildNormalizedImage(dibSlice, "image/bmp", 0, 0, "center", "Embedded document image");
            }
        }
        return null;
    }

    // -------------------------------------------------------------------------
    // Document Assembly (Paragraphs, Inline Runs, Hyperlinks, Lists, Tables, Media)
    // -------------------------------------------------------------------------

    private static List<DocBlock> assembleBlocks(
            byte[] wordDoc,
            byte[] dataStream,
            List<Piece> pieces,
            int maxCp,
            Map<Integer, String> fontTable,
            Map<Integer, StyleDef> styles,
            Map<Integer, Boolean> lfoBulletMap,
            List<PapRange> papRanges,
            List<ChpRange> chpRanges,
            Map<Integer, AnchoredImage> spaImagesByCp,
            Set<String> emittedImageHashes,
            boolean keepImages
    ) {
        List<DocBlock> blocks = new ArrayList<>();
        int papIdx = 0;
        int chpIdx = 0;

        List<StyledRun> paraRuns = new ArrayList<>();
        List<ImageBlock> paraImages = new ArrayList<>();
        List<String> currentRowCells = new ArrayList<>();
        List<TableCell> currentRichCells = new ArrayList<>();
        List<List<String>> pendingTable = new ArrayList<>();
        List<List<TableCell>> pendingRichTable = new ArrayList<>();
        List<Double> pendingTableColWidths = List.of();
        List<ImageBlock> pendingTableImages = new ArrayList<>();

        int fieldState = 0; // 0=none, 1=instr(\x13..\x14), 2=result(\x14..\x15)
        StringBuilder fieldInst = new StringBuilder();
        String activeLinkUrl = null;
        boolean nextPageBreak = false;
        boolean prevWasBel = false;

        int cp = 0;
        for (Piece piece : pieces) {
            if (cp >= maxCp) break;
            int pStart = Math.max(cp, piece.cpStart());
            int pEnd = Math.min(maxCp, piece.cpEnd());
            for (int curCp = pStart; curCp < pEnd; curCp++) {
                int rel = curCp - piece.cpStart();
                int fc = piece.compressed() ? (piece.fcStart() + rel) : (piece.fcStart() + rel * 2);

                char ch;
                if (piece.compressed()) {
                    int bytePos = fc / 2;
                    if (bytePos < 0 || bytePos >= wordDoc.length) continue;
                    ch = decodeCp1252Byte(wordDoc[bytePos] & 0xFF);
                } else {
                    if (fc < 0 || fc + 1 >= wordDoc.length) continue;
                    ch = (char) LittleEndian.getUShort(wordDoc, fc);
                }

                papIdx = findPapIndex(papRanges, papIdx, fc);
                chpIdx = findChpIndex(chpRanges, chpIdx, fc);

                // Field markers
                if (ch == '\u0013') {
                    fieldState = 1;
                    fieldInst.setLength(0);
                    continue;
                }
                if (ch == '\u0014') {
                    fieldState = 2;
                    activeLinkUrl = extractHyperlink(fieldInst.toString());
                    continue;
                }
                if (ch == '\u0015') {
                    fieldState = 0;
                    activeLinkUrl = null;
                    fieldInst.setLength(0);
                    continue;
                }
                if (fieldState == 1) {
                    fieldInst.append(ch);
                    continue;
                }
                if (ch == '\u000C') {
                    nextPageBreak = true;
                    continue;
                }

                // Anchor image check (\u0008 SPA shape or inline \u0001 PICF outside fields)
                AnchoredImage spa = spaImagesByCp.get(curCp);
                if (spa != null) {
                    ImageBlock ib = spa.image();
                    if (keepImages && ib != null && emittedImageHashes.add(sha256Hex(ib.imageBytes()))) {
                        paraImages.add(ib);
                    }
                    continue;
                }
                if (ch == '\u0001') {
                    if (keepImages && fieldState == 0) {
                        PapRange pr = (papIdx < papRanges.size()) ? papRanges.get(papIdx) : null;
                        ChpRange cr = (chpIdx < chpRanges.size()) ? chpRanges.get(chpIdx) : null;
                        CharStyleState st = resolveCharStyle(fontTable, styles, pr != null ? pr.istd() : 0, cr);
                        if (st.fSpec && st.picLocation >= 0 && st.picLocation < dataStream.length) {
                            ImageBlock picIb = extractInlinePicfImage(dataStream, st.picLocation);
                            if (picIb != null && emittedImageHashes.add(sha256Hex(picIb.imageBytes()))) {
                                paraImages.add(picIb);
                            }
                        }
                    }
                    continue;
                }
                if (ch == '\u0008') {
                    continue;
                }

                // Table cell / row delimiter (\u0007)
                if (ch == '\u0007') {
                    PapRange pr = (papIdx >= 0 && papIdx < papRanges.size()) ? papRanges.get(papIdx) : null;
                    ParaProps pp = resolveParaProps(styles, pr);
                    List<StyledRun> cellRuns = trimOuterCellRuns(paraRuns);
                    String cellText = runsPlainText(cellRuns).trim();
                    paraRuns.clear();
                    boolean syntheticDoubleBelRowEnd = !pp.inTable && cellText.isEmpty() && prevWasBel && !currentRowCells.isEmpty();
                    if (pp.ttp || syntheticDoubleBelRowEnd) {
                        if (pendingTableColWidths.isEmpty() && !pp.colWidths.isEmpty()) {
                            pendingTableColWidths = pp.colWidths;
                        }
                        if (!currentRowCells.isEmpty()) {
                            pendingTable.add(new ArrayList<>(currentRowCells));
                            pendingRichTable.add(new ArrayList<>(currentRichCells));
                            currentRowCells.clear();
                            currentRichCells.clear();
                        }
                    } else {
                        currentRowCells.add(cellText);
                        currentRichCells.add(new TableCell(cellRuns, pp.align, null));
                    }
                    if (!paraImages.isEmpty()) {
                        pendingTableImages.addAll(paraImages);
                        paraImages.clear();
                    }
                    prevWasBel = !pp.ttp && !syntheticDoubleBelRowEnd;
                    continue;
                }
                prevWasBel = false;

                // Paragraph end (\r or \n)
                if (ch == '\r' || ch == '\n') {
                    PapRange pr = (papIdx >= 0 && papIdx < papRanges.size()) ? papRanges.get(papIdx) : null;
                    ParaProps pp = resolveParaProps(styles, pr);
                    if (pp.inTable) {
                        // Soft newline inside a table cell
                        appendCharRun(paraRuns, " ", null, null, null);
                        continue;
                    }
                    if (!currentRowCells.isEmpty()) {
                        pendingTable.add(new ArrayList<>(currentRowCells));
                        pendingRichTable.add(new ArrayList<>(currentRichCells));
                        currentRowCells.clear();
                        currentRichCells.clear();
                    }
                    if (!pendingTable.isEmpty()) {
                        blocks.add(buildRichTableBlock(pendingTable, pendingRichTable, pendingTableColWidths));
                        pendingTable.clear();
                        pendingRichTable.clear();
                        pendingTableColWidths = List.of();
                        blocks.addAll(pendingTableImages);
                        pendingTableImages.clear();
                    }

                    flushParagraph(blocks, paraRuns, paraImages, pp, lfoBulletMap, nextPageBreak);
                    nextPageBreak = false;
                    continue;
                }

                if (ch < 32 && ch != '\t') continue;
                String s = ch == '\t' ? "    " : String.valueOf(ch);

                PapRange pr = (papIdx >= 0 && papIdx < papRanges.size()) ? papRanges.get(papIdx) : null;
                ChpRange cr = (chpIdx >= 0 && chpIdx < chpRanges.size()) ? chpRanges.get(chpIdx) : null;
                CharStyleState st = resolveCharStyle(fontTable, styles, pr != null ? pr.istd() : 0, cr);
                appendCharRun(paraRuns, s, st, activeLinkUrl, pr);
            }
            cp = pEnd;
        }

        if (!currentRowCells.isEmpty()) {
            pendingTable.add(new ArrayList<>(currentRowCells));
            pendingRichTable.add(new ArrayList<>(currentRichCells));
        }
        if (!pendingTable.isEmpty()) {
            blocks.add(buildRichTableBlock(pendingTable, pendingRichTable, pendingTableColWidths));
            blocks.addAll(pendingTableImages);
        }
        PapRange lastPap = (!papRanges.isEmpty()) ? papRanges.get(Math.min(papIdx, papRanges.size() - 1)) : null;
        flushParagraph(blocks, paraRuns, paraImages, resolveParaProps(styles, lastPap), lfoBulletMap, nextPageBreak);
        return blocks;
    }

    private static int findPapIndex(List<PapRange> list, int hint, int fc) {
        if (list.isEmpty()) return 0;
        if (hint >= 0 && hint < list.size()) {
            PapRange cur = list.get(hint);
            if (fc >= cur.fcStart() && fc < cur.fcEnd()) return hint;
            if (hint + 1 < list.size()) {
                PapRange next = list.get(hint + 1);
                if (fc >= next.fcStart() && fc < next.fcEnd()) return hint + 1;
            }
        }
        int lo = 0, hi = list.size() - 1;
        while (lo <= hi) {
            int mid = (lo + hi) >>> 1;
            PapRange r = list.get(mid);
            if (fc < r.fcStart()) hi = mid - 1;
            else if (fc >= r.fcEnd()) lo = mid + 1;
            else return mid;
        }
        return Math.min(Math.max(0, lo), list.size() - 1);
    }

    private static int findChpIndex(List<ChpRange> list, int hint, int fc) {
        if (list.isEmpty()) return 0;
        if (hint >= 0 && hint < list.size()) {
            ChpRange cur = list.get(hint);
            if (fc >= cur.fcStart() && fc < cur.fcEnd()) return hint;
            if (hint + 1 < list.size()) {
                ChpRange next = list.get(hint + 1);
                if (fc >= next.fcStart() && fc < next.fcEnd()) return hint + 1;
            }
        }
        int lo = 0, hi = list.size() - 1;
        while (lo <= hi) {
            int mid = (lo + hi) >>> 1;
            ChpRange r = list.get(mid);
            if (fc < r.fcStart()) hi = mid - 1;
            else if (fc >= r.fcEnd()) lo = mid + 1;
            else return mid;
        }
        return Math.min(Math.max(0, lo), list.size() - 1);
    }

    private static List<StyledRun> trimOuterCellRuns(List<StyledRun> runs) {
        if (runs == null || runs.isEmpty()) return List.of();
        List<StyledRun> out = new ArrayList<>(runs.size());
        for (int i = 0; i < runs.size(); i++) {
            StyledRun r = runs.get(i);
            String t = r.text() != null ? r.text() : "";
            if (i == 0) t = t.stripLeading();
            if (i == runs.size() - 1) t = t.stripTrailing();
            if (!t.isEmpty()) {
                out.add(new StyledRun(t, r.bold(), r.italic(), r.underline(), r.strikethrough(),
                        r.code(), r.linkUrl(), r.fontSizePt(), r.colorHex(), r.fontFamily(), r.highlightHex()));
            }
        }
        return out;
    }

    private static TableBlock buildRichTableBlock(List<List<String>> rows, List<List<TableCell>> richRows, List<Double> colWidths) {
        List<String> aligns = new ArrayList<>();
        if (!richRows.isEmpty()) {
            for (TableCell c : richRows.get(0)) {
                aligns.add(c.align() != null ? c.align() : "left");
            }
            List<TableCell> hdr = richRows.get(0);
            boolean anyBold = hdr.stream().flatMap(c -> c.runs().stream()).anyMatch(StyledRun::bold);
            List<TableCell> updatedHdr = new ArrayList<>(hdr.size());
            for (TableCell c : hdr) {
                List<StyledRun> newRuns = anyBold ? c.runs() : c.runs().stream()
                        .map(r -> new StyledRun(r.text(), true, r.italic(), r.underline(), r.strikethrough(),
                                r.code(), r.linkUrl(), r.fontSizePt(), r.colorHex(), r.fontFamily(), r.highlightHex()))
                        .toList();
                updatedHdr.add(new TableCell(newRuns, c.align(), c.bgColorHex() != null ? c.bgColorHex() : "F1F5F9"));
            }
            richRows.set(0, updatedHdr);
        }
        return new TableBlock(new ArrayList<>(rows), aligns, true, new ArrayList<>(richRows), colWidths);
    }

    private static void appendCharRun(List<StyledRun> runs, String text, CharStyleState st, String linkUrl, PapRange pr) {
        if (text == null || text.isEmpty()) return;
        boolean bold = st != null && st.bold;
        boolean italic = st != null && st.italic;
        boolean underline = (st != null && st.underline) || (linkUrl != null && !linkUrl.isBlank());
        boolean strike = st != null && st.strike;
        float fontSizePt = st != null ? st.fontSizePt : StructuredDocument.BASE_FONT_SIZE;
        String colorHex = st != null ? st.colorHex : null;
        String highlightHex = st != null ? st.highlightHex : null;
        String fontFamily = st != null ? st.fontFamily : null;
        boolean code = StructuredDocument.isMonospaceFont(fontFamily);

        if (!runs.isEmpty()) {
            StyledRun prev = runs.get(runs.size() - 1);
            if (prev.bold() == bold && prev.italic() == italic && prev.underline() == underline
                    && prev.strikethrough() == strike && prev.code() == code
                    && Math.abs(prev.fontSizePt() - fontSizePt) < 0.1f
                    && Objects.equals(prev.linkUrl(), linkUrl) && Objects.equals(prev.colorHex(), colorHex)
                    && Objects.equals(prev.fontFamily(), fontFamily)
                    && Objects.equals(prev.highlightHex(), highlightHex)) {
                runs.set(runs.size() - 1, new StyledRun(
                        prev.text() + text, bold, italic, underline, strike, code, linkUrl,
                        fontSizePt, colorHex, fontFamily, highlightHex));
                return;
            }
        }
        runs.add(new StyledRun(text, bold, italic, underline, strike, code, linkUrl,
                fontSizePt, colorHex, fontFamily, highlightHex));
    }

    private static void flushParagraph(
            List<DocBlock> blocks,
            List<StyledRun> paraRuns,
            List<ImageBlock> paraImages,
            ParaProps pp,
            Map<Integer, Boolean> lfoBulletMap,
            boolean pageBreakBefore
    ) {
        String plain = runsPlainText(paraRuns).trim();
        if (!paraRuns.isEmpty() && !plain.isEmpty()) {
            // Trim trailing/leading whitespace inside first/last runs cleanly
            int headingLevel = pp.headingLevel;
            if (headingLevel == 0) {
                headingLevel = inferHeadingFromRuns(paraRuns, plain);
            }
            boolean isList = false;
            boolean orderedList = false;
            if (headingLevel == 0 && pp.ilfo > 0) {
                Boolean isBullet = lfoBulletMap.get(pp.ilfo);
                if (isBullet != null) {
                    isList = true;
                    orderedList = !isBullet;
                } else if (pp.ilfo >= 2) {
                    isList = true;
                    orderedList = false;
                }
            }
            if (headingLevel > 0) {
                List<StyledRun> hRuns = new ArrayList<>();
                float defPt = StructuredDocument.defaultFontSizeForHeading(headingLevel);
                for (StyledRun r : paraRuns) {
                    float sz = r.fontSizePt() > StructuredDocument.BASE_FONT_SIZE + 0.5f ? r.fontSizePt() : defPt;
                    hRuns.add(new StyledRun(r.text(), true, r.italic(), r.underline(), r.strikethrough(),
                            r.code(), r.linkUrl(), sz, r.colorHex(), r.fontFamily(), r.highlightHex()));
                }
                blocks.add(new ParagraphBlock(hRuns, headingLevel, false, false, 0, 0, pp.align, false, pageBreakBefore));
            } else {
                blocks.add(new ParagraphBlock(
                        new ArrayList<>(paraRuns), 0, isList, orderedList, 0, Math.max(0, pp.ilvl), pp.align, false, pageBreakBefore));
            }
        }
        paraRuns.clear();
        if (!paraImages.isEmpty()) {
            blocks.addAll(paraImages);
            paraImages.clear();
        }
    }

    private static int inferHeadingFromRuns(List<StyledRun> runs, String plain) {
        if (plain.length() > 140) return 0;
        boolean allBold = true;
        float maxPt = 0f;
        for (StyledRun r : runs) {
            if (!r.text().isBlank() && !r.bold()) allBold = false;
            maxPt = Math.max(maxPt, r.fontSizePt());
        }
        if (maxPt >= 22f) return 1;
        if (maxPt >= 16.5f) return 2;
        if (maxPt >= 13.5f && allBold) return 3;
        return 0;
    }

    // -------------------------------------------------------------------------
    // SPRM Decoding Helpers
    // -------------------------------------------------------------------------

    private static ParaProps resolveParaProps(Map<Integer, StyleDef> styles, PapRange pr) {
        ParaProps pp = new ParaProps();
        if (pr == null) return pp;

        List<StyleDef> chain = styleChain(styles, pr.istd());
        for (StyleDef s : chain) {
            pp.headingLevel = Math.max(pp.headingLevel, headingFromStyleDef(s));
            applyPapSprms(s.papxSprms, pp);
        }
        applyPapSprms(pr.grpprl(), pp);
        return pp;
    }

    private static CharStyleState resolveCharStyle(Map<Integer, String> fontTable, Map<Integer, StyleDef> styles, int istd, ChpRange cr) {
        CharStyleState st = new CharStyleState();
        List<StyleDef> chain = styleChain(styles, istd);
        for (StyleDef s : chain) {
            applyChpSprms(s.chpxSprms, st);
        }
        if (cr != null && cr.grpprl().length > 0) {
            applyChpSprms(cr.grpprl(), st);
        }
        if (st.ftc >= 0 && fontTable != null) {
            st.fontFamily = fontTable.get(st.ftc);
        }
        return st;
    }

    private static List<StyleDef> styleChain(Map<Integer, StyleDef> styles, int istd) {
        List<StyleDef> rev = new ArrayList<>();
        Set<Integer> seen = new HashSet<>();
        int cur = istd;
        while (cur >= 0 && cur != 4095 && seen.add(cur)) {
            StyleDef def = styles.get(cur);
            if (def == null) break;
            rev.add(def);
            cur = def.istdBase;
        }
        Collections.reverse(rev);
        return rev;
    }

    private static int headingFromStyleDef(StyleDef s) {
        if (s.sti >= 1 && s.sti <= 6) return s.sti;
        if (s.sti == 62 || "Title".equalsIgnoreCase(s.name)) return 1;
        if (s.sti == 74 || "Subtitle".equalsIgnoreCase(s.name)) return 2;
        if (s.name != null) {
            Matcher m = HEADING_STYLE_PATTERN.matcher(s.name);
            if (m.find()) return Integer.parseInt(m.group(1));
        }
        return 0;
    }

    private static void applyPapSprms(byte[] sprms, ParaProps pp) {
        if (sprms == null || sprms.length < 2) return;
        int pos = 0;
        while (pos + 2 <= sprms.length) {
            int opcode = LittleEndian.getUShort(sprms, pos);
            pos += 2;
            int opLen = sprmOperandLength(opcode, sprms, pos);
            if (opLen < 0 || pos + opLen > sprms.length) break;
            switch (opcode) {
                case 0x2403, 0x2461 -> { // sprmPJc / sprmPJc80
                    int jc = sprms[pos] & 0xFF;
                    if (jc == 1) pp.align = "center";
                    else if (jc == 2) pp.align = "right";
                    else pp.align = "left";
                }
                case 0x2416 -> pp.inTable = (sprms[pos] != 0); // sprmPFInTable
                case 0x2417 -> pp.ttp = (sprms[pos] != 0); // sprmPFTtp
                case 0x260A -> pp.ilvl = sprms[pos] & 0xFF; // sprmPIlvl
                case 0x460B -> { // sprmPIlfo
                    if (opLen >= 2) pp.ilfo = LittleEndian.getUShort(sprms, pos);
                }
                case 0xD608 -> { // sprmTDefTable
                    if (opLen >= 7 && pos + 2 < sprms.length) {
                        int itcMac = sprms[pos + 2] & 0xFF;
                        int centersOff = pos + 3;
                        if (itcMac > 0 && itcMac <= 32 && centersOff + (itcMac + 1) * 2 <= pos + opLen) {
                            List<Double> widths = new ArrayList<>(itcMac);
                            double sum = 0;
                            for (int c = 0; c < itcMac; c++) {
                                int left = LittleEndian.getShort(sprms, centersOff + c * 2);
                                int right = LittleEndian.getShort(sprms, centersOff + (c + 1) * 2);
                                double w = Math.max(120, right - left);
                                widths.add(w);
                                sum += w;
                            }
                            if (sum > 0) {
                                List<Double> fracs = new ArrayList<>(itcMac);
                                for (double w : widths) fracs.add(w / sum);
                                pp.colWidths = fracs;
                            }
                        }
                    }
                }
                default -> {}
            }
            pos += opLen;
        }
    }

    private static void applyChpSprms(byte[] sprms, CharStyleState st) {
        if (sprms == null || sprms.length < 2) return;
        int pos = 0;
        while (pos + 2 <= sprms.length) {
            int opcode = LittleEndian.getUShort(sprms, pos);
            pos += 2;
            int opLen = sprmOperandLength(opcode, sprms, pos);
            if (opLen < 0 || pos + opLen > sprms.length) break;
            switch (opcode) {
                case 0x0835 -> st.bold = resolveToggle(sprms[pos] & 0xFF, st.bold); // sprmCFBold
                case 0x0836 -> st.italic = resolveToggle(sprms[pos] & 0xFF, st.italic); // sprmCFItalic
                case 0x0837 -> st.strike = resolveToggle(sprms[pos] & 0xFF, st.strike); // sprmCFStrike
                case 0x2A3E -> st.underline = (sprms[pos] & 0xFF) != 0; // sprmCKul
                case 0x4A4F, 0x4A50, 0x4A51, 0x4A5E -> { // sprmCRgFtc0..2 / Bi
                    if (opLen >= 2) st.ftc = LittleEndian.getUShort(sprms, pos);
                }
                case 0x4A43 -> { // sprmCHps
                    if (opLen >= 2) {
                        int hps = LittleEndian.getUShort(sprms, pos);
                        if (hps >= 10 && hps <= 200) st.fontSizePt = hps / 2.0f;
                    }
                }
                case 0x2A0C -> { // sprmCHighlight
                    int ico = sprms[pos] & 0xFF;
                    if (ico > 0 && ico < ICO_PALETTE.length) st.highlightHex = ICO_PALETTE[ico];
                }
                case 0x2A42 -> { // sprmCIco
                    int ico = sprms[pos] & 0xFF;
                    if (ico > 0 && ico < ICO_PALETTE.length && !"000000".equals(ICO_PALETTE[ico])) {
                        st.colorHex = ICO_PALETTE[ico];
                    }
                }
                case 0x6870 -> { // sprmCCv (COLORREF RGB0)
                    if (opLen >= 4) {
                        int r = sprms[pos] & 0xFF;
                        int g = sprms[pos + 1] & 0xFF;
                        int b = sprms[pos + 2] & 0xFF;
                        st.colorHex = String.format("%02X%02X%02X", r, g, b);
                    }
                }
                case 0x0855 -> st.fSpec = (sprms[pos] & 0xFF) != 0; // sprmCFSpec
                case 0x6A03 -> { // sprmCPicLocation
                    if (opLen >= 4) st.picLocation = LittleEndian.getInt(sprms, pos);
                }
                default -> {}
            }
            pos += opLen;
        }
    }

    private static boolean resolveToggle(int val, boolean base) {
        if (val == 0) return false;
        if (val == 1) return true;
        if (val == 0x81) return !base;
        return base;
    }

    private static int sprmOperandLength(int opcode, byte[] sprms, int pos) {
        int spra = (opcode >> 13) & 0x07;
        return switch (spra) {
            case 0, 1 -> 1;
            case 2, 4, 5 -> 2;
            case 3 -> 4;
            case 7 -> 3;
            case 6 -> {
                if (pos >= sprms.length) yield -1;
                if (opcode == 0xD608 && pos + 2 <= sprms.length) {
                    yield LittleEndian.getUShort(sprms, pos) + 2;
                }
                int len = sprms[pos] & 0xFF;
                yield len + 1;
            }
            default -> -1;
        };
    }

    private static ImageBlock extractInlinePicfImage(byte[] dataStream, int offset) {
        if (offset < 0 || offset + 68 >= dataStream.length) return null;
        int cbHeader = LittleEndian.getUShort(dataStream, offset + 4);
        int start = offset + Math.max(68, cbHeader);
        if (start + 8 >= dataStream.length) return null;
        // Try Escher blip embedded after PICF
        int rt = LittleEndian.getUShort(dataStream, start + 2);
        if (rt >= 0xF01A && rt <= 0xF029) {
            return decodeEscherBlipAtOffset(dataStream, start);
        }
        return null;
    }

    private static String extractHyperlink(String inst) {
        if (inst == null || inst.isBlank()) return null;
        Matcher m = HYPERLINK_PATTERN.matcher(inst);
        if (m.find()) {
            String url = m.group(1) != null ? m.group(1) : m.group(2);
            return url != null ? url.trim() : null;
        }
        return null;
    }

    private static String runsPlainText(List<StyledRun> runs) {
        StringBuilder sb = new StringBuilder();
        for (StyledRun r : runs) {
            if (r.text() != null) sb.append(r.text());
        }
        return sb.toString();
    }

    private static char decodeCp1252Byte(int b) {
        return switch (b) {
            case 0x80 -> '\u20AC';
            case 0x85 -> '\u2026';
            case 0x91 -> '\u2018';
            case 0x92 -> '\u2019';
            case 0x93 -> '\u201C';
            case 0x94 -> '\u201D';
            case 0x95 -> '\u2022';
            case 0x96 -> '\u2013';
            case 0x97 -> '\u2014';
            default -> (char) b;
        };
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception e) {
            return Integer.toHexString(Arrays.hashCode(bytes));
        }
    }
}
