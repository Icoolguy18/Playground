import test from "node:test";
import assert from "node:assert/strict";
import {buildGraphIR} from "../frontend/graph/graphIR.js";
import {executionPlan} from "../frontend/graph/executionPlan.js";

function fork(operation) {
    return buildGraphIR({
        modelName: "Fork",
        nodes: [
            {id:"m", name:"join", type:operation, params:{dim:"feature"}},
            {id:"f", name:"projection", type:"Linear", params:{out_features:3}},
            {id:"x", name:"image", type:"Input", params:{shape:[5]}},
            {id:"y", name:"output", type:"Linear", params:{out_features:2}}
        ],
        edges: [
            {fromNodeId:"f", toNodeId:"m", inputIndex:0},
            {fromNodeId:"x", toNodeId:"m", inputIndex:1},
            {fromNodeId:"x", toNodeId:"f"},
            {fromNodeId:"m", toNodeId:"y"}
        ]
    });
}

test("execution order is independent of argument order and retains shared inputs", () => {
    const graph = fork("Concat");
    const before = structuredClone(graph);
    const plan = executionPlan(graph, "channels_last");
    assert.deepEqual(plan.issues, []);
    assert.deepEqual(plan.steps.map(s => s.id), ["x","f","m","y"]);
    assert.deepEqual(plan.steps[2].inputVars, ["projection","image"]);
    assert.deepEqual(plan.steps[2].inputShapes, [[3],[5]]);
    assert.equal(plan.steps[3].params.in_features, 8);
    assert.deepEqual(plan.inputs, ["image"]);
    assert.deepEqual(plan.outputs, ["output"]);
    assert.deepEqual(graph, before);
});

test("a failed merge diagnoses the root cause only", () => {
    const plan = executionPlan(fork("Add"), "channels_first");
    assert.deepEqual(plan.issues.map(issue => issue.nodeIds), [["m"]]);
    assert.match(plan.issues[0].message, /equal shapes.*\[3\] and \[5\]/);
    assert.deepEqual(plan.outputs, []);
});
