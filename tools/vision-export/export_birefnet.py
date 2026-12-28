#!/usr/bin/env python3
"""Export ZhengPeng7/BiRefNet_lite (MIT) to standard ONNX (opset 17) with pure-ONNX DeformConv."""
from __future__ import annotations

import argparse
import os
import time
import numpy as np
import torch
import torch.nn.functional as F
import torchvision.ops
from transformers import AutoModelForImageSegmentation
import onnxruntime as ort


def deform_conv2d_onnx(
    input: torch.Tensor,
    offset: torch.Tensor,
    weight: torch.Tensor,
    bias: torch.Tensor | None = None,
    stride: tuple[int, int] | int = (1, 1),
    padding: tuple[int, int] | int = (0, 0),
    dilation: tuple[int, int] | int = (1, 1),
    mask: torch.Tensor | None = None,
) -> torch.Tensor:
    if isinstance(stride, int):
        stride = (stride, stride)
    if isinstance(padding, int):
        padding = (padding, padding)
    if isinstance(dilation, int):
        dilation = (dilation, dilation)

    b, c_in, h_in, w_in = input.shape
    c_out, _, kh, kw = weight.shape
    _, _, h_out, w_out = offset.shape

    sh, sw = stride
    ph, pw = padding
    dh, dw = dilation

    # Pad input cleanly if needed
    if ph > 0 or pw > 0:
        x_pad = F.pad(input, (pw, pw, ph, ph))
    else:
        x_pad = input
    h_pad = h_in + 2 * ph
    w_pad = w_in + 2 * pw

    # Base grid for output positions in padded coordinates:
    # (out_y * sh - ph) + ph = out_y * sh
    ys = torch.arange(h_out, device=input.device, dtype=offset.dtype) * sh
    xs = torch.arange(w_out, device=input.device, dtype=offset.dtype) * sw
    base_y, base_x = torch.meshgrid(ys, xs, indexing="ij")  # [h_out, w_out]

    ky = torch.arange(kh, device=input.device, dtype=offset.dtype) * dh
    kx = torch.arange(kw, device=input.device, dtype=offset.dtype) * dw
    ker_y, ker_x = torch.meshgrid(ky, kx, indexing="ij")  # [kh, kw]
    ker_y = ker_y.reshape(kh * kw, 1, 1)
    ker_x = ker_x.reshape(kh * kw, 1, 1)

    # offset shape: [B, 2*kh*kw, h_out, w_out] -> [B, kh*kw, 2, h_out, w_out]
    off = offset.view(b, kh * kw, 2, h_out, w_out)
    sample_y = base_y.unsqueeze(0).unsqueeze(0) + ker_y.unsqueeze(0) + off[:, :, 0]
    sample_x = base_x.unsqueeze(0).unsqueeze(0) + ker_x.unsqueeze(0) + off[:, :, 1]

    # Normalize to [-1, 1] for align_corners=True
    grid_y = 2.0 * sample_y / float(h_pad - 1) - 1.0
    grid_x = 2.0 * sample_x / float(w_pad - 1) - 1.0
    grid = torch.stack((grid_x, grid_y), dim=-1)  # [B, kh*kw, h_out, w_out, 2]

    # GridSample expects 4D input [B*kh*kw, C_in, h_pad, w_pad] -> actually loop/stack or batch repeat
    x_rep = x_pad.unsqueeze(1).expand(b, kh * kw, c_in, h_pad, w_pad).reshape(b * kh * kw, c_in, h_pad, w_pad)
    grid_flat = grid.reshape(b * kh * kw, h_out, w_out, 2)
    sampled = F.grid_sample(x_rep, grid_flat, mode="bilinear", padding_mode="zeros", align_corners=True)
    sampled = sampled.view(b, kh * kw, c_in, h_out, w_out)

    if mask is not None:
        # mask: [B, kh*kw, h_out, w_out]
        sampled = sampled * mask.unsqueeze(2)

    # Rearrange to [B, C_in * kh * kw, h_out * w_out] and multiply with weight [C_out, C_in * kh * kw]
    cols = sampled.permute(0, 2, 1, 3, 4).reshape(b, c_in * kh * kw, h_out * w_out)
    w_mat = weight.reshape(c_out, c_in * kh * kw)
    out = torch.matmul(w_mat, cols).reshape(b, c_out, h_out, w_out)
    if bias is not None:
        out = out + bias.view(1, c_out, 1, 1)
    return out


def verify_deform_parity() -> None:
    torch.manual_seed(0)
    x = torch.randn(1, 16, 32, 32)
    off = torch.randn(1, 2 * 9, 32, 32) * 0.5
    m = torch.rand(1, 9, 32, 32)
    w = torch.randn(24, 16, 3, 3)
    b = torch.randn(24)
    ref = torchvision.ops.deform_conv2d(x, off, w, b, padding=1, mask=m)
    got = deform_conv2d_onnx(x, off, w, b, padding=1, mask=m)
    max_diff = (ref - got).abs().max().item()
    print(f"DeformConv2d parity max_diff={max_diff:.2e}")
    assert max_diff < 1e-4, f"DeformConv2d parity failed: {max_diff}"


class BiRefNetOnnxWrapper(torch.nn.Module):
    def __init__(self, model: torch.nn.Module):
        super().__init__()
        self.model = model

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.model(x)[-1].sigmoid()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", default="ZhengPeng7/BiRefNet_lite")
    parser.add_argument("--out", default="server/acklet/models/birefnet-lite.onnx")
    parser.add_argument("--size", type=int, default=1024)
    args = parser.parse_args()

    verify_deform_parity()

    print(f"Loading {args.repo}...")
    model = AutoModelForImageSegmentation.from_pretrained(args.repo, trust_remote_code=True)
    model.eval()

    # Patch DeformableConv2d instances in-place to use pure-ONNX deform_conv2d_onnx
    patched = 0
    for mod in model.modules():
        if mod.__class__.__name__ == "DeformableConv2d":
            def make_fwd(m):
                def fwd(x):
                    offset = m.offset_conv(x)
                    modulator = 2.0 * torch.sigmoid(m.modulator_conv(x))
                    return deform_conv2d_onnx(
                        input=x,
                        offset=offset,
                        weight=m.regular_conv.weight,
                        bias=m.regular_conv.bias,
                        padding=m.padding,
                        mask=modulator,
                        stride=m.stride,
                    )
                return fwd
            mod.forward = make_fwd(mod)
            patched += 1
    print(f"Patched {patched} DeformableConv2d modules for standard ONNX export.")

    wrapper = BiRefNetOnnxWrapper(model).eval()
    dummy = torch.randn(1, 3, args.size, args.size)
    with torch.no_grad():
        pt_out = wrapper(dummy).numpy()

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    t0 = time.perf_counter()
    torch.onnx.export(
        wrapper,
        dummy,
        args.out,
        input_names=["input"],
        output_names=["output"],
        opset_version=17,
        do_constant_folding=True,
        dynamo=False,
    )
    print(f"Exported to {args.out} in {time.perf_counter() - t0:.1f}s ({os.path.getsize(args.out) / 1024 / 1024:.1f} MB)")

    sess = ort.InferenceSession(args.out, providers=["CPUExecutionProvider"])
    ort_out = sess.run(None, {"input": dummy.numpy()})[0]
    diff = np.max(np.abs(pt_out - ort_out))
    print(f"ONNX Runtime parity max_diff={diff:.2e}, shape={ort_out.shape}")


if __name__ == "__main__":
    main()
