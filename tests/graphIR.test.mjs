import assert from "node:assert/strict";
import test from "node:test";
import { LAYER_CATALOG } from "../frontend/components/Constants.js";
import { INPUT_COUNTS } from "../frontend/graph/operations.js";
import { buildGraphIR, inputsOf } from "../frontend/graph/graphIR.js";

test("every palette operation has an input contract", () => {
    for (const type of Object.keys(LAYER_CATALOG)) {
        const count = type === "Input" ? 0 : 1;
        const expected = LAYER_CATALOG[type].kind === "merge" ? {min:2, max:type === "Subtract" ? 2 : null} : {min:count, max:count};
        assert.deepEqual(INPUT_COUNTS[type], expected);
    }
});

test("merge operations take two or more inputs", () => {
    for (const type of ["Concat", "Add"]) {
        assert.deepEqual(INPUT_COUNTS[type], {min: 2, max: null});
    }
});

test("IR is independent of framework, layout and later edits", () => {
    const node = {id: "a", name: "input_1", type: "Input", params: {shape: [3, 224, 224]}, x: 42};
    const graph = {modelName: "example", framework: "keras_3", nodes: [node], edges: []};
    const ir = buildGraphIR(graph);
    node.x = 93;
    assert.deepEqual(ir, buildGraphIR({...graph, framework: "pytorch_2"}));
    assert.ok(!("framework" in ir) && !("x" in ir.nodes[0]));
    node.params.shape[0] = 1;
    assert.equal(ir.nodes[0].params.shape[0], 3);
    assert.deepEqual(JSON.parse(JSON.stringify(ir)), ir);
});

test("input order is local to each destination and respects explicit slots", () => {
    const edges = [
        {fromNodeId: "a", toNodeId: "merge"},
        {fromNodeId: "a", toNodeId: "skip"},
        {fromNodeId: "b", toNodeId: "merge", inputIndex: 0},
        {fromNodeId: "skip", toNodeId: "merge"}
    ];
    const ir = buildGraphIR({nodes: [], edges});
    assert.deepEqual(inputsOf(ir, "merge").map(edge => edge.fromNodeId), ["b", "a", "skip"]);
    assert.deepEqual(ir.edges.map(edge => edge.inputIndex), [1, 0, 0, 2]);
    assert.equal(edges[0].inputIndex, undefined);
    assert.deepEqual(buildGraphIR(ir), ir);
});
