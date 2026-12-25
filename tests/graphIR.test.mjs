import assert from "node:assert/strict";
import test from "node:test";
import { LAYER_CATALOG } from "../frontend/components/Constants.js";
import { INPUT_COUNTS } from "../frontend/graph/operations.js";

test("every palette operation has an input contract", () => {
    for (const type of Object.keys(LAYER_CATALOG)) {
        const count = type === "Input" ? 0 : 1;
        assert.deepEqual(INPUT_COUNTS[type], {min: count, max: count});
    }
});

test("merge operations take two or more inputs", () => {
    for (const type of ["Concat", "Add"]) {
        assert.deepEqual(INPUT_COUNTS[type], {min: 2, max: null});
    }
});
