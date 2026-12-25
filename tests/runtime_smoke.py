"""Run the generated code for trusted test fixtures with real PyTorch and Keras."""
import json
import os
from pathlib import Path
import subprocess

os.environ.setdefault("KERAS_BACKEND", "torch")
import keras
import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
GENERATOR = """
import { EMITTERS } from './frontend/emitters/registry.js';
import { mergeGraph } from './tests/test_constants/mergeGraphs.mjs';
const cases = {};
for (const [name, graph] of Object.entries({
    vector: mergeGraph(),
    channel: mergeGraph([3,5,7], 'channel'),
    height: mergeGraph([3,5,7], 'height'),
    width: mergeGraph([3,5,7], 'width')
})) {
    cases[name] = [EMITTERS.pytorch_2.generate(graph), EMITTERS.keras_3.generate(graph)];
}
console.log(JSON.stringify(cases));
"""


def check(axis, sources):
    size = (2, 3) if axis == "vector" else (2, 3, 5, 7)
    sample = np.linspace(-1, 1, num=np.prod(size), dtype=np.float32).reshape(size)
    residual = np.maximum(sample, 0) + sample + sample
    dim = {"vector": 1, "channel": 1, "height": 2, "width": 3}[axis]
    expected = np.concatenate([residual, sample], axis=dim)
    for backend, source in zip(("torch", "keras"), sources):
        scope = {}
        exec(compile(source, f"{axis}.{backend}.py", "exec"), scope)
        if backend == "torch":
            model = scope["ResidualJoin"]().eval()
            with torch.no_grad():
                result = model(torch.from_numpy(sample)).numpy()
        else:
            value = np.moveaxis(sample, 1, -1) if sample.ndim == 4 else sample
            result = keras.ops.convert_to_numpy(scope["model"](value, training=False))
            if result.ndim == 4:
                result = np.moveaxis(result, -1, 1)
        np.testing.assert_allclose(result, expected, rtol=1e-6, atol=1e-6)
        print(backend, axis, result.shape, "passed")


if __name__ == "__main__":
    cases = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", GENERATOR], cwd=ROOT, text=True
    ))
    print("PyTorch", torch.__version__, "Keras", keras.__version__, keras.backend.backend())
    for axis, sources in cases.items():
        check(axis, sources)
