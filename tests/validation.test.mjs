import test from "node:test";
import assert from "node:assert/strict";
import { buildGraphIR } from "../frontend/graph/graphIR.js";
import { validateGraph } from "../frontend/graph/validateGraph.js";
import { EMITTERS } from "../frontend/emitters/registry.js";

function graph(types, links) {
    const nodes = Object.entries(types).map(([id, type]) => ({id, name: id, type}));
    const edges = links.map(([fromNodeId, toNodeId, inputIndex]) => ({fromNodeId, toNodeId, inputIndex}));
    return buildGraphIR({modelName: "Example", nodes, edges});
}

const residual = {x: "Input", f: "Linear", y: "Add"};
const links = [["x","f"], ["x","y"], ["f","y"]];
const codes = ir => validateGraph(ir).map(issue => issue.code);

test("both emitters stop before rendering an invalid join or dropping an output", () => {
    const broken = graph({input_1: "Input", flatten_6: "Flatten", linear_8: "Linear",
        linear_7: "Linear", softmax_9: "Softmax"}, [
        ["input_1","flatten_6"], ["input_1","linear_8"], ["flatten_6","linear_7"],
        ["linear_8","linear_7"], ["linear_7","softmax_9"]
    ]);
    const split = graph({x: "Input", a: "Flatten", b: "ReLU"}, [["x","a"], ["x","b"]]);
    for (const emitter of Object.values(EMITTERS)) {
        assert.throws(() => emitter.generate(broken), /linear_7 expects 1 input but receives 2/);
        assert.equal(emitter.preview(split).code, null);
        const missingShape = emitter.preview(graph(residual, links));
        assert.equal(missingShape.code, null);
        assert.equal(missingShape.issues[0].code, "unresolved-shape");
    }
});

test("empty and input-only graphs explain the next required connection", () => {
    assert.deepEqual(codes(graph({}, [])), ["missing-input"]);
    assert.deepEqual(codes(graph({x: "Input"}, [])), ["missing-output"]);
});

test("export checks distinguish input count and existing shape inference limits", () => {
    const twoInputs = graph({x: "Input", y: "Input", z: "Add"}, [["x","z"], ["y","z"]]);
    assert.deepEqual(validateGraph(twoInputs), []);
    const wrongRank = graph({x: "Input", conv: "Conv2d"}, [["x","conv"]]);
    wrongRank.nodes[0].params.shape = [10];
    wrongRank.nodes[1].params = {out_channels: 8, kernel_size: 3};
    for (const emitter of Object.values(EMITTERS)) {
        assert.equal(emitter.preview(twoInputs).issues[0].code, "multiple-inputs");
        const {issues, code} = emitter.preview(wrongRank);
        assert.equal(code, null);
        assert.equal(issues[0].code, "unresolved-shape");
    }
});

test("cycles identify their participants separately from unreachable descendants", () => {
    const ir = graph({x: "Input", a: "ReLU", b: "ReLU", c: "Flatten", d: "ReLU"},
        [["a","b"], ["b","a"], ["b","c"], ["x","d"]]);
    const issues = validateGraph(ir);
    assert.deepEqual(issues.find(i => i.code === "cycle").nodeIds, ["a","b"]);
    assert.deepEqual(issues.find(i => i.code === "disconnected").nodeIds, ["a","b","c"]);
    assert.ok(codes(graph({x: "Input", a: "ReLU"}, [["a","a"]])).includes("cycle"));
});

test("output discovery uses the original graph even if a merge has too many inputs", () => {
    const ir = graph({...residual, y: "Linear", out: "Softmax"}, [...links, ["y","out"]]);
    assert.deepEqual(codes(ir), ["input-count"]);
    const branches = graph({x: "Input", a: "ReLU", b: "Flatten"}, [["x","a"], ["x","b"]]);
    const [issue] = validateGraph(branches);
    assert.equal(issue.code, "multiple-outputs");
    assert.equal(issue.severity, "warning");
});

test("fan-out and ordered merges are structurally valid", () => {
    for (const y of ["Add", "Concat"]) {
        const ir = graph({...residual, y}, links);
        const before = structuredClone(ir);
        assert.deepEqual(validateGraph(ir), []);
        assert.deepEqual(ir, before);
    }
});

test("input contracts distinguish sources, unary layers and merges", () => {
    assert.ok(codes(graph(residual, links.slice(0, 2))).includes("input-count"));
    assert.ok(codes(graph(residual, [...links, ["y","x"]])).includes("input-count"));
    const issues = validateGraph(graph({...residual, y: "Linear"}, links));
    assert.deepEqual(issues.map(issue => issue.nodeIds), [["y"]]);
    assert.match(issues[0].message, /expects 1 input but receives 2 from x, f/);
});

test("explicit input slots must form a permutation of the destination indices", () => {
    for (const slot of [0, -1, 0.5, 2, null]) {
        const ir = graph(residual, [["x","f"], ["x","y",0], ["f","y",slot]]);
        assert.deepEqual(codes(ir), ["input-slot"]);
    }
});

test("invalid identities, operations and dangling endpoints are reported", () => {
    const ir = graph({x: "Input", y: "Missing"}, [["z","y"]]);
    ir.nodes.push({...ir.nodes[0]}, {...ir.nodes[0], id: "duplicate"});
    const found = codes(ir);
    for (const code of ["node-id","node-name","operation","endpoint"]) assert.ok(found.includes(code));
});
