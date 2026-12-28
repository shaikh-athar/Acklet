# Vision ONNX Models & Commercial Licenses

All ONNX models used by Acklet's Background Remover and Watermark Remover were verified for commercial use before inclusion:

| Tool | Role | Model | Source Repository | Input Resolution | License | Commercial Use |
|---|---|---|---|---|---|---|
| Background Remover | Primary segmentation | BiRefNet-lite (`birefnet-lite.onnx`) | `ZhengPeng7/BiRefNet_lite` | `1024×1024` | MIT | Yes |
| Background Remover | Lighter fallback | U2-Netp (`u2netp.onnx`) | `xuebinqin/U-2-Net` (via `tomjackson2023/rembg`) | `320×320` | Apache-2.0 | Yes |
| Background Remover | Alpha matting & defringe | OpenCV Joint Guided Filter | `org.openpnp:opencv` (`4.9.0-0`) | Full resolution | Apache-2.0 | Yes |
| Watermark Remover | Crop inpainting | LaMa (`lama.onnx`) | `saic-mdal/lama` (via `Carve/LaMa-ONNX`) | `512×512` crop | Apache-2.0 | Yes |
| Watermark Remover | Text watermark OCR | PaddleOCR DBNet (`ppocr-det.onnx`) | `PaddlePaddle/PaddleOCR` (via `SWHL/RapidOCR`) | Dynamic (32-aligned) | Apache-2.0 | Yes |
| Inference Runtime | ONNX Execution | Microsoft ONNX Runtime (`1.32.0`) | `com.microsoft.onnxruntime:onnxruntime` | — | MIT | Yes |
