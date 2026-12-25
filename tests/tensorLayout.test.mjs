import assert from "node:assert/strict";
import test from "node:test";
import { inputShape, sampleAxis } from "../frontend/graph/tensorLayout.js";

test("only image inputs change order and the stored shape stays intact", () => {
    const shape = Object.freeze([3, 12, 20]);
    assert.deepEqual(inputShape(shape, "channels_last"), [12, 20, 3]);
    assert.deepEqual(inputShape(shape, "channels_first"), [3, 12, 20]);
    for (const sample of [[7], [12, 7]]) {
        assert.deepEqual(inputShape(sample, "channels_last"), sample);
    }
    for (const invalid of [[], [0], [1.5], [-1, 2], undefined]) {
        assert.equal(inputShape(invalid, "channels_last"), null);
    }
});

test("sample axes follow rank and layout without counting the batch", () => {
    const axes = ["channel", "height", "width"];
    assert.deepEqual(axes.map(axis => sampleAxis(axis, 3, "channels_first")), [0, 1, 2]);
    assert.deepEqual(axes.map(axis => sampleAxis(axis, 3, "channels_last")), [2, 0, 1]);
    assert.equal(sampleAxis("feature", 2, "channels_first"), 1);
    assert.equal(sampleAxis("height", 1, "channels_last"), null);
    assert.equal(sampleAxis("batch", 3, "channels_last"), null);
});
