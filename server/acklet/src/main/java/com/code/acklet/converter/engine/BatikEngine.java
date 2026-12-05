package com.code.acklet.converter.engine;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.exception.ConversionException;
import lombok.extern.slf4j.Slf4j;
import org.apache.batik.transcoder.TranscoderInput;
import org.apache.batik.transcoder.TranscoderOutput;
import org.apache.batik.transcoder.image.PNGTranscoder;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;

@Slf4j
@Component
public class BatikEngine implements ConversionEngine {

    @Override
    public String getName() {
        return "batik";
    }

    @Override
    public boolean supports(String inputType, String outputType) {
        if (inputType == null || outputType == null) return false;
        String in = inputType.toLowerCase().trim();
        String out = outputType.toLowerCase().trim();
        return "svg".equals(in) && ("png".equals(out) || "jpg".equals(out) || "jpeg".equals(out));
    }

    @Override
    public void convert(Path source, Path target, String inExt, String outExt, ConversionOptions options, ProgressListener listener) throws Exception {
        if (listener != null) listener.onProgress(20);

        try (InputStream in = Files.newInputStream(source);
             OutputStream out = Files.newOutputStream(target)) {

            org.apache.batik.transcoder.SVGAbstractTranscoder transcoder = "jpg".equalsIgnoreCase(outExt) || "jpeg".equalsIgnoreCase(outExt)
                    ? new org.apache.batik.transcoder.image.JPEGTranscoder()
                    : new org.apache.batik.transcoder.image.PNGTranscoder();

            if (transcoder instanceof org.apache.batik.transcoder.image.JPEGTranscoder jpegTranscoder) {
                jpegTranscoder.addTranscodingHint(org.apache.batik.transcoder.image.JPEGTranscoder.KEY_QUALITY, 0.95f);
            }

            // Default 2x scale for crisp rendering
            float width = 800f;
            float height = 600f;
            if (options != null && options.getResizeWidth() != null && options.getResizeWidth() > 0) {
                width = options.getResizeWidth().floatValue();
            }
            if (options != null && options.getResizeHeight() != null && options.getResizeHeight() > 0) {
                height = options.getResizeHeight().floatValue();
            }
            transcoder.addTranscodingHint(org.apache.batik.transcoder.SVGAbstractTranscoder.KEY_WIDTH, width);

            TranscoderInput input = new TranscoderInput(in);
            TranscoderOutput output = new TranscoderOutput(out);

            transcoder.transcode(input, output);
        } catch (Exception e) {
            throw new ConversionException("CONVERSION_FAILED: Failed to rasterize vector graphics: " + e.getMessage());
        }

        if (listener != null) listener.onProgress(100);
    }
}

