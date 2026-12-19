package com.code.acklet.vision;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtProvider;
import ai.onnxruntime.OrtSession;
import org.junit.jupiter.api.Test;

import java.nio.FloatBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumSet;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OnnxModelTimingTest {

    @Test
    void timeBiRefNetLiteOnnxInference() throws Exception {
        Path modelPath = Path.of("models/birefnet-lite.onnx");
        assertTrue(Files.exists(modelPath), "Missing model at " + modelPath.toAbsolutePath());

        EnumSet<OrtProvider> availableProviders = OrtEnvironment.getAvailableProviders();
        System.out.println("Available ORT Providers: " + availableProviders);

        long loadStart = System.nanoTime();
        try (OrtEnvironment env = OrtEnvironment.getEnvironment();
             OrtSession.SessionOptions opts = new OrtSession.SessionOptions()) {
            opts.setIntraOpNumThreads(Math.min(8, Runtime.getRuntime().availableProcessors()));
            opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);

            try (OrtSession session = env.createSession(modelPath.toString(), opts)) {
                long loadMs = (System.nanoTime() - loadStart) / 1_000_000;
                System.out.println("Model load time: " + loadMs + " ms");

                float[] inputData = new float[1 * 3 * 1024 * 1024];
                for (int i = 0; i < inputData.length; i++) {
                    inputData[i] = (i % 255) / 255.0f;
                }
                long[] shape = new long[]{1, 3, 1024, 1024};

                try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(inputData), shape)) {
                    for (int run = 1; run <= 3; run++) {
                        long t0 = System.nanoTime();
                        try (OrtSession.Result result = session.run(Map.of("input", tensor))) {
                            long inferMs = (System.nanoTime() - t0) / 1_000_000;
                            long[] outShape = result.get(0).getInfo() instanceof ai.onnxruntime.TensorInfo ti
                                    ? ti.getShape() : new long[0];
                            System.out.printf("Run %d inference time: %d ms, output shape=[%d, %d, %d, %d]%n",
                                    run, inferMs, outShape[0], outShape[1], outShape[2], outShape[3]);
                            assertEquals(4, outShape.length);
                            assertEquals(1024, outShape[2]);
                            assertEquals(1024, outShape[3]);
                        }
                    }
                }
            }
        }
    }
}
