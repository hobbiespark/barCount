"""Converts the Beat This! small model to ONNX for the browser.

Model and weights: https://github.com/CPJKU/beat_this (MIT)

Usage:
    python export_model.py <path to the beat_this repository> <path to small0.ckpt> <output folder>

Output:
    beat_this_small.onnx   input spect [1, frames, 128], outputs beat and downbeat [1, frames] (logits)
    mel_filterbank.bin     float32 [513, 128], the same mel filters as the original preprocessing

Beat This! small 모델을 브라우저용 ONNX로 변환한다.

모델과 가중치: https://github.com/CPJKU/beat_this (MIT)

사용법:
    python export_model.py <beat_this 저장소 경로> <small0.ckpt 경로> <출력 폴더>

출력:
    beat_this_small.onnx   입력 spect [1, 프레임, 128], 출력 beat와 downbeat [1, 프레임] (로짓)
    mel_filterbank.bin     float32 [513, 128], 원본 전처리와 같은 멜 필터
"""

import sys
import time
import types
from pathlib import Path

import numpy as np
import torch

repo, ckpt, out_dir = sys.argv[1], sys.argv[2], Path(sys.argv[3])
sys.path.insert(0, repo)

from beat_this.inference import load_model  # noqa: E402
from beat_this.preprocessing import LogMelSpect  # noqa: E402

out_dir.mkdir(parents=True, exist_ok=True)
onnx_path = out_dir / "beat_this_small.onnx"


class Wrapper(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, spect):
        out = self.model(spect)
        return out["beat"], out["downbeat"]


model = Wrapper(load_model(ckpt)).eval()
print("parameters:", sum(p.numel() for p in model.parameters()))

original = Wrapper(load_model(ckpt)).eval()


def rotate(self, x, *args, **kwargs):
    """Same calculation as rotary-embedding-torch. The original is exported with a fixed length, so replace it.

    rotary-embedding-torch와 같은 계산. 원래 구현은 길이를 상수로 굳혀 변환되므로 바꾼다.
    """
    position = torch.arange(x.shape[-2], dtype=x.dtype)
    angle = position[:, None] * self.freqs[None, :]
    cos, sin = angle.cos(), angle.sin()
    even, odd = x[..., 0::2], x[..., 1::2]
    return torch.stack((even * cos - odd * sin, odd * cos + even * sin), dim=-1).flatten(-2)


for module in model.modules():
    if type(module).__name__ == "RotaryEmbedding":
        module.rotate_queries_or_keys = types.MethodType(rotate, module)

example = torch.randn(1, 500, 128)

torch.onnx.export(
    model,
    (example,),
    str(onnx_path),
    input_names=["spect"],
    output_names=["beat", "downbeat"],
    dynamic_axes={"spect": {1: "frames"}, "beat": {1: "frames"}, "downbeat": {1: "frames"}},
    opset_version=17,
    dynamo=False,
)
print("onnx MB:", round(onnx_path.stat().st_size / 1e6, 2))

fb = LogMelSpect().spect_class.mel_scale.fb.numpy().astype("<f4")
assert fb.shape == (513, 128), fb.shape
(out_dir / "mel_filterbank.bin").write_bytes(fb.tobytes())

import onnxruntime as ort  # noqa: E402

options = ort.SessionOptions()
options.intra_op_num_threads = 1
session = ort.InferenceSession(str(onnx_path), options, providers=["CPUExecutionProvider"])
for frames in (150, 300, 500, 750):
    x = torch.randn(1, frames, 128)
    with torch.inference_mode():
        expected = [t.numpy() for t in original(x)]
    actual = session.run(None, {"spect": x.numpy()})
    diff = max(float(np.abs(a - b).max()) for a, b in zip(expected, actual))
    start = time.perf_counter()
    for _ in range(3):
        session.run(None, {"spect": x.numpy()})
    ms = (time.perf_counter() - start) / 3 * 1000
    print(f"frames {frames}: max diff {diff:.2e}, {ms:.0f} ms (1 thread)")
    assert diff < 1e-2, "변환한 모델의 출력이 원본과 다릅니다"

# Reference values that the test page uses to check that the JavaScript preprocessing matches the original.
# The signal comes from a fixed formula, so the browser can recreate exactly the same one.
# 자바스크립트 전처리가 원본과 같은지 시험 페이지에서 확인할 기준값.
# 신호는 정해진 식으로 만들므로 브라우저에서 똑같이 다시 만들 수 있다.
state, noise = 1, np.empty(22050, dtype=np.float64)
for i in range(len(noise)):
    state = (state * 48271) % 2147483647
    noise[i] = state / 2147483647 - 0.5
t = np.arange(22050) / 22050
signal = 0.3 * np.sin(2 * np.pi * 110 * t) + 0.2 * np.sin(2 * np.pi * 1760 * t) + 0.1 * noise
spect = LogMelSpect()(torch.tensor(signal, dtype=torch.float32)).numpy().astype("<f4")
test_dir = out_dir.parent / "test"
test_dir.mkdir(exist_ok=True)
(test_dir / "mel_reference.bin").write_bytes(spect.tobytes())
print("mel reference:", spect.shape)
