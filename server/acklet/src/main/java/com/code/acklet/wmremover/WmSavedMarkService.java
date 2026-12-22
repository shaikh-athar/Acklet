package com.code.acklet.wmremover;

import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.vision.ImageIoHelper;
import com.code.acklet.vision.OpenCvBootstrap;
import com.code.acklet.vision.VisionProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.opencv.core.*;
import org.opencv.imgcodecs.Imgcodecs;
import org.opencv.imgproc.Imgproc;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class WmSavedMarkService {

    private static final int MAX_MARKS_PER_USER = 50;
    private static final int COARSE_MAX_SIDE = 480;
    private static final double COARSE_MIN_SCORE = 0.56;
    private static final double FINE_MATCH_THRESHOLD = 0.72;
    private static final double[] COARSE_SCALES = {0.6, 0.75, 0.9, 1.0, 1.15, 1.3, 1.5};
    private static final double[] FINE_OFFSETS = {0.92, 0.96, 1.0, 1.04, 1.08};

    private final WmSavedMarkRepository repository;
    private final VisionProperties properties;

    // Fingerprint & decoded grayscale template cache so uploads never reprocess saved library marks
    private final Map<String, CachedTemplate> templateCache = new ConcurrentHashMap<>();

    public record SavedMarkDto(
            String id,
            String name,
            int bboxX,
            int bboxY,
            int bboxW,
            int bboxH,
            int sourceW,
            int sourceH,
            String fingerprintHash,
            String fingerprintDhash,
            String templateDataUrl,
            String maskDataUrl,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record SavedMarkMatchResult(
            boolean matched,
            String markId,
            String name,
            int x,
            int y,
            int width,
            int height,
            String maskDataUrl
    ) {}

    public record GuestCandidate(
            String id,
            String name,
            int sourceW,
            int sourceH,
            String templateBase64,
            String maskBase64
    ) {}

    private record CachedTemplate(
            String key,
            byte[] templateGrayPng,
            byte[] maskGrayPng,
            int sourceW,
            int sourceH,
            String fingerprintHash,
            String fingerprintDhash
    ) {}

    public List<SavedMarkDto> listMarks(UUID userId) {
        return repository.findByUserIdOrderByUpdatedAtDesc(userId).stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public SavedMarkDto saveMark(
            UUID userId,
            String rawName,
            byte[] imageBytes,
            byte[] maskBytes,
            Integer regionX,
            Integer regionY,
            Integer regionW,
            Integer regionH
    ) throws Exception {
        OpenCvBootstrap.ensureLoaded();
        if (imageBytes == null || imageBytes.length == 0) {
            throw new IllegalArgumentException("Source image is required to save a watermark mark.");
        }

        ImageIoHelper.DecodedImage dec = ImageIoHelper.readAndNormalizeExtended(imageBytes, properties);
        BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(dec.image(), dec.iccProfile());
        int imgW = srgb.getWidth();
        int imgH = srgb.getHeight();
        Mat bgr = ImageIoHelper.bufferedImageToBgrMat(srgb);
        Mat maskGray = new Mat(imgH, imgW, CvType.CV_8UC1, Scalar.all(0));

        try {
            Rect bbox = null;
            if (maskBytes != null && maskBytes.length > 0) {
                ImageIoHelper.DecodedImage mDec = ImageIoHelper.readAndNormalizeExtended(maskBytes, properties);
                Mat mMat = ImageIoHelper.bufferedImageToBgraMat(mDec.image());
                Mat resized = new Mat();
                try {
                    if (mMat.cols() != imgW || mMat.rows() != imgH) {
                        Imgproc.resize(mMat, resized, new Size(imgW, imgH), 0, 0, Imgproc.INTER_NEAREST);
                    } else {
                        mMat.copyTo(resized);
                    }
                    byte[] rgba = new byte[imgW * imgH * 4];
                    byte[] bin = new byte[imgW * imgH];
                    resized.get(0, 0, rgba);
                    for (int i = 0; i < imgW * imgH; i++) {
                        int b = rgba[i * 4] & 0xFF;
                        int g = rgba[i * 4 + 1] & 0xFF;
                        int r = rgba[i * 4 + 2] & 0xFF;
                        int a = rgba[i * 4 + 3] & 0xFF;
                        bin[i] = ((a > 20 && (r > 128 || g > 128 || b > 128)) || (r > 200 && g > 200 && b > 200))
                                ? (byte) 255 : (byte) 0;
                    }
                    maskGray.put(0, 0, bin);
                } finally {
                    mMat.release();
                    resized.release();
                }
            }

            if (regionX != null && regionY != null && regionW != null && regionH != null && regionW > 4 && regionH > 4) {
                int rx = Math.max(0, Math.min(imgW - 1, regionX));
                int ry = Math.max(0, Math.min(imgH - 1, regionY));
                int rw = Math.max(1, Math.min(imgW - rx, regionW));
                int rh = Math.max(1, Math.min(imgH - ry, regionH));
                bbox = new Rect(rx, ry, rw, rh);
                Mat regionMask = new Mat(maskGray, bbox);
                try {
                    if (Core.countNonZero(regionMask) == 0) {
                        Imgproc.rectangle(maskGray, bbox, new Scalar(255), -1);
                    }
                } finally {
                    regionMask.release();
                }
            } else {
                Mat nz = new Mat();
                Core.findNonZero(maskGray, nz);
                if (!nz.empty()) {
                    bbox = Imgproc.boundingRect(nz);
                }
                nz.release();
            }

            if (bbox == null || bbox.width < 6 || bbox.height < 6) {
                throw new IllegalArgumentException("No watermark region found to save.");
            }

            Mat tplCropBgr = new Mat(bgr, bbox);
            Mat maskCrop = new Mat(maskGray, bbox);
            Mat tplCropGray = new Mat();
            try {
                Imgproc.cvtColor(tplCropBgr, tplCropGray, Imgproc.COLOR_BGR2GRAY);
                String fpHash = computeMaskFingerprintHash(maskCrop, tplCropGray);
                String dHash = computeDHash(tplCropGray);

                // Deduplicate identical mark per user
                Optional<WmSavedMarkEntity> existing = repository.findByUserIdAndFingerprintHash(userId, fpHash);
                if (existing.isPresent()) {
                    WmSavedMarkEntity ent = existing.get();
                    if (rawName != null && !rawName.isBlank()) {
                        ent.setName(sanitizeName(rawName, ent.getName()));
                    }
                    ent.setUpdatedAt(Instant.now());
                    return toDto(repository.save(ent));
                }

                if (repository.countByUserId(userId) >= MAX_MARKS_PER_USER) {
                    throw new IllegalArgumentException("Saved watermark library limit reached (" + MAX_MARKS_PER_USER + "). Delete an old mark first.");
                }

                byte[] tplPng = encodeMatPng(tplCropBgr);
                byte[] maskPng = encodeMatPng(maskCrop);
                Instant now = Instant.now();
                String defaultName = "Mark " + (repository.countByUserId(userId) + 1);
                WmSavedMarkEntity entity = WmSavedMarkEntity.builder()
                        .id(UUID.randomUUID())
                        .userId(userId)
                        .name(sanitizeName(rawName, defaultName))
                        .maskPng(maskPng)
                        .templatePng(tplPng)
                        .fingerprintHash(fpHash)
                        .fingerprintDhash(dHash)
                        .bboxX(bbox.x)
                        .bboxY(bbox.y)
                        .bboxW(bbox.width)
                        .bboxH(bbox.height)
                        .sourceW(imgW)
                        .sourceH(imgH)
                        .createdAt(now)
                        .updatedAt(now)
                        .build();

                WmSavedMarkEntity saved = repository.save(entity);
                warmCache(saved);
                return toDto(saved);
            } finally {
                tplCropGray.release();
                tplCropBgr.release();
                maskCrop.release();
            }
        } finally {
            bgr.release();
            maskGray.release();
        }
    }

    @Transactional
    public SavedMarkDto renameMark(UUID userId, UUID markId, String newName) {
        WmSavedMarkEntity entity = repository.findByIdAndUserId(markId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved mark not found."));
        String clean = sanitizeName(newName, null);
        if (clean == null || clean.isBlank()) {
            throw new IllegalArgumentException("Mark name cannot be empty.");
        }
        entity.setName(clean);
        entity.setUpdatedAt(Instant.now());
        WmSavedMarkEntity saved = repository.save(entity);
        evictCacheById(markId.toString());
        warmCache(saved);
        return toDto(saved);
    }

    @Transactional
    public void deleteMark(UUID userId, UUID markId) {
        WmSavedMarkEntity entity = repository.findByIdAndUserId(markId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved mark not found."));
        repository.delete(entity);
        evictCacheById(markId.toString());
    }

    public SavedMarkMatchResult matchForUser(UUID userId, byte[] imageBytes) throws IOException {
        List<WmSavedMarkEntity> marks = repository.findByUserIdOrderByUpdatedAtDesc(userId);
        if (marks.isEmpty()) {
            return new SavedMarkMatchResult(false, null, null, 0, 0, 0, 0, null);
        }
        List<CachedTemplate> templates = marks.stream().map(this::getOrWarmCache).toList();
        Map<String, String> names = new HashMap<>();
        Map<String, String> masks = new HashMap<>();
        for (WmSavedMarkEntity m : marks) {
            names.put(m.getId().toString(), m.getName());
            masks.put(m.getId().toString(), Base64.getEncoder().encodeToString(m.getMaskPng()));
        }
        return runCoarseToFineMatch(imageBytes, templates, names, masks);
    }

    public SavedMarkMatchResult matchGuestCandidates(byte[] imageBytes, List<GuestCandidate> candidates) throws IOException {
        if (candidates == null || candidates.isEmpty()) {
            return new SavedMarkMatchResult(false, null, null, 0, 0, 0, 0, null);
        }
        OpenCvBootstrap.ensureLoaded();
        List<CachedTemplate> templates = new ArrayList<>();
        Map<String, String> names = new HashMap<>();
        Map<String, String> masks = new HashMap<>();
        for (GuestCandidate c : candidates) {
            if (c.templateBase64() == null || c.templateBase64().isBlank()) continue;
            byte[] tplBytes = decodeBase64Payload(c.templateBase64());
            byte[] maskBytes = (c.maskBase64() != null && !c.maskBase64().isBlank()) ? decodeBase64Payload(c.maskBase64()) : null;
            templates.add(new CachedTemplate(
                    c.id(),
                    tplBytes,
                    maskBytes,
                    Math.max(1, c.sourceW()),
                    Math.max(1, c.sourceH()),
                    "",
                    ""
            ));
            names.put(c.id(), c.name() != null ? c.name() : "Saved Mark");
            if (maskBytes != null) {
                masks.put(c.id(), Base64.getEncoder().encodeToString(maskBytes));
            }
        }
        return runCoarseToFineMatch(imageBytes, templates, names, masks);
    }

    /**
     * Coarse-to-fine multi-scale matching:
     * 1. Downscale input image once to max 480px.
     * 2. Run multi-scale TM_CCOEFF_NORMED on the downscaled copy for each cached template.
     * 3. Refine ONLY the top coarse candidates at full resolution in a tight local ROI.
     */
    private SavedMarkMatchResult runCoarseToFineMatch(
            byte[] imageBytes,
            List<CachedTemplate> templates,
            Map<String, String> names,
            Map<String, String> masks
    ) throws IOException {
        OpenCvBootstrap.ensureLoaded();
        ImageIoHelper.DecodedImage dec = ImageIoHelper.readAndNormalizeExtended(imageBytes, properties);
        BufferedImage srgb = ImageIoHelper.toSrgbPreservingProfile(dec.image(), dec.iccProfile());
        Mat fullBgr = ImageIoHelper.bufferedImageToBgrMat(srgb);
        Mat fullGray = new Mat();
        Mat coarseGray = new Mat();

        try {
            Imgproc.cvtColor(fullBgr, fullGray, Imgproc.COLOR_BGR2GRAY);
            int fullW = fullGray.cols();
            int fullH = fullGray.rows();
            double coarseFactor = Math.min(1.0, (double) COARSE_MAX_SIDE / Math.max(fullW, fullH));
            int cw = Math.max(32, (int) Math.round(fullW * coarseFactor));
            int ch = Math.max(32, (int) Math.round(fullH * coarseFactor));
            Imgproc.resize(fullGray, coarseGray, new Size(cw, ch), 0, 0, Imgproc.INTER_AREA);

            String bestId = null;
            double bestFineScore = 0.0;
            Rect bestRect = null;

            for (CachedTemplate entry : templates) {
                Mat tplRaw = Imgcodecs.imdecode(new MatOfByte(entry.templateGrayPng()), Imgcodecs.IMREAD_GRAYSCALE);
                if (tplRaw.empty()) {
                    tplRaw.release();
                    continue;
                }
                Mat maskRaw = (entry.maskGrayPng() != null && entry.maskGrayPng().length > 0)
                        ? Imgcodecs.imdecode(new MatOfByte(entry.maskGrayPng()), Imgcodecs.IMREAD_GRAYSCALE)
                        : new Mat();

                try {
                    double baseRefScale = (entry.sourceW() > 0 && entry.sourceH() > 0)
                            ? Math.min((double) fullW / entry.sourceW(), (double) fullH / entry.sourceH())
                            : 1.0;

                    record CoarsePeak(double scale, int fx, int fy, int fw, int fh, double score) {}
                    List<CoarsePeak> topPeaks = new ArrayList<>();

                    for (double rel : COARSE_SCALES) {
                        double fullScale = Math.max(0.25, Math.min(3.0, baseRefScale * rel));
                        int twFull = Math.max(8, (int) Math.round(tplRaw.cols() * fullScale));
                        int thFull = Math.max(8, (int) Math.round(tplRaw.rows() * fullScale));
                        if (twFull >= fullW || thFull >= fullH) continue;

                        int twCoarse = Math.max(6, (int) Math.round(twFull * coarseFactor));
                        int thCoarse = Math.max(6, (int) Math.round(thFull * coarseFactor));
                        if (twCoarse >= cw || thCoarse >= ch) continue;

                        Mat tplC = new Mat();
                        Mat res = new Mat();
                        try {
                            Imgproc.resize(tplRaw, tplC, new Size(twCoarse, thCoarse), 0, 0, Imgproc.INTER_AREA);
                            Imgproc.matchTemplate(coarseGray, tplC, res, Imgproc.TM_CCOEFF_NORMED);
                            Core.MinMaxLocResult mm = Core.minMaxLoc(res);
                            if (Double.isFinite(mm.maxVal) && mm.maxVal >= COARSE_MIN_SCORE) {
                                int fx = Math.max(0, (int) Math.round(mm.maxLoc.x / coarseFactor));
                                int fy = Math.max(0, (int) Math.round(mm.maxLoc.y / coarseFactor));
                                topPeaks.add(new CoarsePeak(fullScale, fx, fy, twFull, thFull, mm.maxVal));
                            }
                        } finally {
                            tplC.release();
                            res.release();
                        }
                    }

                    topPeaks.sort(Comparator.comparingDouble(CoarsePeak::score).reversed());
                    int refineLimit = Math.min(2, topPeaks.size());

                    for (int p = 0; p < refineLimit; p++) {
                        CoarsePeak peak = topPeaks.get(p);
                        for (double fineOff : FINE_OFFSETS) {
                            double fineScale = peak.scale() * fineOff;
                            int tw = Math.max(8, (int) Math.round(tplRaw.cols() * fineScale));
                            int th = Math.max(8, (int) Math.round(tplRaw.rows() * fineScale));
                            if (tw >= fullW || th >= fullH) continue;

                            int pad = 28;
                            int rx1 = Math.max(0, peak.fx() - pad);
                            int ry1 = Math.max(0, peak.fy() - pad);
                            int rx2 = Math.min(fullW, peak.fx() + tw + pad);
                            int ry2 = Math.min(fullH, peak.fy() + th + pad);
                            if (rx2 - rx1 <= tw || ry2 - ry1 <= th) continue;

                            Rect roi = new Rect(rx1, ry1, rx2 - rx1, ry2 - ry1);
                            Mat roiGray = new Mat(fullGray, roi);
                            Mat tplF = new Mat();
                            Mat resF = new Mat();
                            try {
                                Imgproc.resize(tplRaw, tplF, new Size(tw, th), 0, 0,
                                        fineScale >= 1.0 ? Imgproc.INTER_LINEAR : Imgproc.INTER_AREA);
                                Imgproc.matchTemplate(roiGray, tplF, resF, Imgproc.TM_CCOEFF_NORMED);
                                Core.MinMaxLocResult mm = Core.minMaxLoc(resF);
                                if (Double.isFinite(mm.maxVal) && mm.maxVal >= FINE_MATCH_THRESHOLD && mm.maxVal > bestFineScore) {
                                    bestFineScore = mm.maxVal;
                                    bestId = entry.key();
                                    bestRect = new Rect(rx1 + (int) Math.round(mm.maxLoc.x), ry1 + (int) Math.round(mm.maxLoc.y), tw, th);
                                }
                            } finally {
                                roiGray.release();
                                tplF.release();
                                resF.release();
                            }
                        }
                    }
                } finally {
                    tplRaw.release();
                    maskRaw.release();
                }
            }

            if (bestId != null && bestRect != null) {
                log.info("WM library match found: markId={} score={} box=({},{} {}x{})",
                        bestId, String.format(Locale.ROOT, "%.3f", bestFineScore),
                        bestRect.x, bestRect.y, bestRect.width, bestRect.height);
                String maskB64 = masks.get(bestId);
                return new SavedMarkMatchResult(
                        true,
                        bestId,
                        names.getOrDefault(bestId, "Saved Mark"),
                        bestRect.x,
                        bestRect.y,
                        bestRect.width,
                        bestRect.height,
                        maskB64 != null ? "data:image/png;base64," + maskB64 : null
                );
            }
            return new SavedMarkMatchResult(false, null, null, 0, 0, 0, 0, null);
        } finally {
            fullBgr.release();
            fullGray.release();
            coarseGray.release();
        }
    }

    private CachedTemplate getOrWarmCache(WmSavedMarkEntity entity) {
        String id = entity.getId().toString();
        String cacheKey = id + ":" + entity.getUpdatedAt().toEpochMilli();
        CachedTemplate hit = templateCache.get(cacheKey);
        if (hit != null) return hit;
        return warmCache(entity);
    }

    private CachedTemplate warmCache(WmSavedMarkEntity entity) {
        String id = entity.getId().toString();
        String cacheKey = id + ":" + entity.getUpdatedAt().toEpochMilli();
        CachedTemplate cached = new CachedTemplate(
                id,
                entity.getTemplatePng(),
                entity.getMaskPng(),
                entity.getSourceW(),
                entity.getSourceH(),
                entity.getFingerprintHash(),
                entity.getFingerprintDhash()
        );
        evictCacheById(id);
        templateCache.put(cacheKey, cached);
        return cached;
    }

    private void evictCacheById(String markId) {
        String prefix = markId + ":";
        templateCache.keySet().removeIf(k -> k.startsWith(prefix));
    }

    private String computeMaskFingerprintHash(Mat maskCrop, Mat tplGray) throws Exception {
        Mat normMask = new Mat();
        Mat normTpl = new Mat();
        try {
            Imgproc.resize(maskCrop, normMask, new Size(32, 32), 0, 0, Imgproc.INTER_NEAREST);
            Imgproc.resize(tplGray, normTpl, new Size(16, 16), 0, 0, Imgproc.INTER_AREA);
            byte[] mBytes = new byte[32 * 32];
            byte[] tBytes = new byte[16 * 16];
            normMask.get(0, 0, mBytes);
            normTpl.get(0, 0, tBytes);
            for (int i = 0; i < mBytes.length; i++) {
                mBytes[i] = (mBytes[i] & 0xFF) > 127 ? (byte) 1 : (byte) 0;
            }
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            md.update(mBytes);
            md.update(tBytes);
            return HexFormat.of().formatHex(md.digest());
        } finally {
            normMask.release();
            normTpl.release();
        }
    }

    private String computeDHash(Mat tplGray) {
        Mat tiny = new Mat();
        try {
            Imgproc.resize(tplGray, tiny, new Size(9, 8), 0, 0, Imgproc.INTER_AREA);
            byte[] px = new byte[9 * 8];
            tiny.get(0, 0, px);
            long hash = 0L;
            int bit = 0;
            for (int y = 0; y < 8; y++) {
                for (int x = 0; x < 8; x++) {
                    int left = px[y * 9 + x] & 0xFF;
                    int right = px[y * 9 + x + 1] & 0xFF;
                    if (left > right) hash |= (1L << bit);
                    bit++;
                }
            }
            return String.format("%016x", hash);
        } finally {
            tiny.release();
        }
    }

    private byte[] encodeMatPng(Mat mat) {
        MatOfByte mob = new MatOfByte();
        try {
            Imgcodecs.imencode(".png", mat, mob);
            return mob.toArray();
        } finally {
            mob.release();
        }
    }

    private SavedMarkDto toDto(WmSavedMarkEntity e) {
        return new SavedMarkDto(
                e.getId().toString(),
                e.getName(),
                e.getBboxX(),
                e.getBboxY(),
                e.getBboxW(),
                e.getBboxH(),
                e.getSourceW(),
                e.getSourceH(),
                e.getFingerprintHash(),
                e.getFingerprintDhash(),
                "data:image/png;base64," + Base64.getEncoder().encodeToString(e.getTemplatePng()),
                "data:image/png;base64," + Base64.getEncoder().encodeToString(e.getMaskPng()),
                e.getCreatedAt(),
                e.getUpdatedAt()
        );
    }

    private static byte[] decodeBase64Payload(String raw) {
        int comma = raw.indexOf(',');
        String clean = comma >= 0 ? raw.substring(comma + 1) : raw;
        return Base64.getDecoder().decode(clean);
    }

    private static String sanitizeName(String raw, String fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String clean = raw.trim().replaceAll("\\s+", " ");
        return clean.length() > 80 ? clean.substring(0, 80) : clean;
    }
}
