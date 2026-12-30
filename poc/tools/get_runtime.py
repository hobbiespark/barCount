"""Downloads the ONNX Runtime Web (MIT) files from the npm registry into the vendor folder. Run it once.

Usage: python tools/get_runtime.py

ONNX Runtime Web(MIT) 실행 파일을 npm 저장소에서 받아 vendor 폴더에 둔다. 처음 한 번만 실행한다.

사용법: python tools/get_runtime.py
"""

import base64
import hashlib
import io
import tarfile
import urllib.request
from pathlib import Path

VERSION = "1.31.1"
URL = f"https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-{VERSION}.tgz"
SHA512 = "5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw=="
FILES = [
    "ort.webgpu.min.mjs",
    "ort-wasm-simd-threaded.asyncify.mjs",
    "ort-wasm-simd-threaded.asyncify.wasm",
    "ort.wasm.min.mjs",
    "ort-wasm-simd-threaded.mjs",
    "ort-wasm-simd-threaded.wasm",
]

target = Path(__file__).resolve().parent.parent / "vendor" / "onnxruntime-web"

print(f"onnxruntime-web {VERSION}을 받는 중입니다 (약 35 MB)")
data = urllib.request.urlopen(URL, timeout=120).read()
if base64.b64encode(hashlib.sha512(data).digest()).decode() != SHA512:
    raise SystemExit("받은 파일의 체크섬이 다릅니다. 설치하지 않았습니다.")

target.mkdir(parents=True, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(data)) as archive:
    for name in FILES:
        (target / name).write_bytes(archive.extractfile(f"package/dist/{name}").read())
        print("  ", name)
print("끝났습니다:", target)
