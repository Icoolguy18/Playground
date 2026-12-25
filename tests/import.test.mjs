import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseHTML, DOMParser} from "linkedom";
import {graphCards, graphXML} from "../frontend/util/graphCards.js";
import {readGraph} from "../frontend/util/graphImport.js";
import {DEFAULT_PARAMS, FRAMEWORK_REGISTRY} from "../frontend/components/Constants.js";

const {document, window} = parseHTML(readFileSync(new URL("../frontend/playground.html", import.meta.url), "utf8"));
Object.assign(globalThis, {document, window, CustomEvent: window.CustomEvent, DOMParser,
    XMLSerializer: class {serializeToString(element) {return element.toString();}}});
const sample = () => graphCards({
    modelName: "TwoBranches", framework: FRAMEWORK_REGISTRY.keras_3,
    nodes: ["Concat","Input","ReLU","Dropout"].map((type,i) => ({
        id: "node_" + (i+2), type, name: type.toLowerCase() + "_" + (i+2),
        x: -10.25 + i, y: i * 20, params: structuredClone(DEFAULT_PARAMS[type])
    })),
    edges: [[3,4],[3,5],[4,2],[5,2]].map(([a,b]) => ({fromNodeId:"node_"+a,toNodeId:"node_"+b}))
});
const read = file => readGraph(JSON.stringify(file));

test("typed XML and JSON preserve explicit slots and discard stale metadata", () => {
    const file = sample();
    file.layers[3].params.p = 0;
    file.connections.reverse();
    file.layers[0].outputShape = [999];
    file.layers[0].documentation = "untrusted";
    const source = read(file);
    assert.deepEqual(readGraph(graphXML(file)), source);
    const cards = graphCards(source);
    assert.deepEqual(cards.connections.slice(0,2).map(c => c.fromNodeId), ["node_4","node_5"]);
    assert.deepEqual(cards.layers[0].outputShape, [224,224,6]);
    assert.notEqual(cards.layers[0].documentation, "untrusted");
    assert.deepEqual(readGraph(graphXML(cards)), source);
});

test("legacy records fill missing indices and incomplete drafts reopen", () => {
    const file = sample();
    file.connections.splice(0,1);
    for (const edge of file.connections) delete edge.inputIndex;
    assert.deepEqual(read(file).edges.map(e => e.inputIndex), [0,1,0]);
});

test("invalid schemas, references, values and XML declarations are rejected", () => {
    for (const change of [
        f => f.schemaVersion++, f => f.framework="onnx", f => f.layers[1].id="node_2",
        f => f.layers[0].name="a()", f => f.layers[2].type="constructor",
        f => f.layers[1].params.shape=["3"], f => f.layers[3].params.p=1.5,
        f => f.connections[0].toNodeId="missing", f => f.connections[3].inputIndex=0,
        f => f.connections.push(f.connections[0]), f => f.layers[2].x=null
    ]) {
        const file = sample();
        change(file);
        assert.throws(() => read(file), Error, change.toString());
    }
    assert.throws(() => readGraph("<!DOCTYPE modelGraph><modelGraph/>"));
    assert.throws(() => readGraph("<modelGraph><x/><x/></modelGraph>"), /Repeated/);
});
