"""Execute trusted palette fixtures, comparing target shapes and shared outputs."""
import json
import os
from pathlib import Path
import subprocess

os.environ.setdefault("KERAS_BACKEND", "torch")
import keras
import numpy as np
import torch

generator = """
import {catalogueCases} from './tests/test_constants/catalogue.mjs';
for (const {type,id,cards,code,supported} of catalogueCases()) {
    if (supported) console.log(JSON.stringify([type,id,cards.layers.at(-1).outputShape,code]));
}
"""
cases = subprocess.check_output(
    ["node", "--input-type=module", "-e", generator],
    cwd=Path(__file__).resolve().parents[1], text=True
).splitlines()
x = np.linspace(-3, 3, 288, dtype=np.float32).reshape(2, 3, 6, 8)
outputs = {}
for line in cases:
    name, target, shape, code = json.loads(line)
    scope = {}
    exec(compile(code, f"{name}.{target}.py", "exec"), scope)
    if target == "pytorch_2":
        with torch.no_grad():
            y = scope["CatalogExample"]().eval()(torch.from_numpy(x)).numpy()
    else:
        y = keras.ops.convert_to_numpy(scope["model"](np.moveaxis(x, 1, -1), training=False))
    assert list(y.shape) == [2, *shape], (name, target, y.shape, shape)
    assert np.isfinite(y).all(), (name, target)
    if target == "keras_3":
        y = np.moveaxis(y, -1, 1)
    # LogSoftmax deliberately acts on the last axis, which differs by image layout.
    if name in outputs and name != "LogSoftmax":
        np.testing.assert_allclose(y, outputs[name], atol=1e-5, rtol=1e-5, err_msg=name)
    outputs[name] = y
    print(name, target, "passed")
print(len(cases), "generated models passed")
