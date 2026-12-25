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

test("the nine-node image classifier retains feature order and counts across targets", () => {
    const types = ["Concat", "Input", "Flatten", "Conv2d", "Conv2d", "Conv2d", "Flatten", "Linear", "Softmax"];
    const file = graphCards({
        modelName: "testModelAdddAndConcat", framework: FRAMEWORK_REGISTRY.keras_3,
        nodes: types.map((type, i) => ({
            id: "node_" + (i+2), name: type.toLowerCase() + "_" + (i+2),
            type, params: structuredClone(DEFAULT_PARAMS[type]), x:i, y:i
        })),
        edges: [[3,5],[3,6],[5,4],[6,7],[7,8],[4,2],[8,2],[2,9],[9,10]]
            .map(([a,b]) => ({fromNodeId:"node_"+a, toNodeId:"node_"+b}))
    });
    file.connections.reverse();
    const source = readGraph(graphXML(graphCards(read(file))));
    for (const framework of [FRAMEWORK_REGISTRY.pytorch_2, FRAMEWORK_REGISTRY.keras_3]) {
        const cards = graphCards({...source, framework});
        assert.deepEqual(cards.layers[0].inputShapes, [[1577088],[1548800]]);
        assert.deepEqual(cards.layers.at(-1).outputShape, [10]);
        assert.equal(cards.layers.reduce((sum, layer) => sum + layer.parameters.trainable, 0), 31269930);
    }
});

test("legacy records fill missing indices and incomplete drafts reopen", () => {
    const file = sample();
    file.connections.splice(0,1);
    for (const edge of file.connections) delete edge.inputIndex;
    assert.deepEqual(read(file).edges.map(e => e.inputIndex), [0,1,0]);
});

test("a display name containing spaces survives import but blocks unsafe Python", async () => {
    const {EMITTERS} = await import("../frontend/emitters/registry.js");
    const file = sample();
    file.modelName = "My classifier";
    const draft = readGraph(graphXML(file));
    assert.equal(draft.modelName, file.modelName);
    assert.equal(EMITTERS.pytorch_2.preview(draft).code, null);
    draft.modelName = "MyClassifier";
    assert.match(EMITTERS.pytorch_2.generate(draft), /class MyClassifier/);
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

test("preview, cancel, import, edit, reconnect and re-export without stale state", async () => {
    const {initGraphImport} = await import("../frontend/components/GraphImport.js");
    const {spawnNode} = await import("../frontend/components/nodes/NodeManager.js");
    const {connectionManager} = await import("../frontend/components/nodes/ConnectionManager.js");
    const {modelState} = await import("../frontend/components/ModelState.js");
    window.Element.prototype.getBoundingClientRect = () => ({left:0, top:0, width:10, height:10});
    initGraphImport();
    spawnNode("Input", 0, 0);
    const picker = document.getElementById("graphFile");
    const dialog = document.getElementById("graphPreview");
    const apply = document.getElementById("confirmImport");
    dialog.showModal = () => {};
    dialog.close = () => dialog.dispatchEvent(new window.Event("close"));
    const choose = async text => {
        picker.files = [{size:text.length, text:async () => text}];
        picker.dispatchEvent(new window.Event("change"));
        await new Promise(resolve => setImmediate(resolve));
    };
    let updates = 0;
    window.addEventListener("modelGraphUpdated", () => updates++);
    await choose("bad file");
    assert.ok(apply.hidden);
    const file = sample();
    await choose(JSON.stringify(file));
    dialog.close();
    assert.ok(modelState.nodes.has("node_1"));
    assert.equal(updates, 0);
    file.connections.reverse();
    await choose(graphXML(file));
    assert.equal(apply.hidden, false);
    apply.click();
    assert.equal(updates, 1);
    assert.equal(modelState.framework.id, "keras_3");
    assert.equal(modelState.nodes.get("node_2").x, -10.25);
    assert.equal(connectionManager.connections.length, 4);
    const control = document.querySelector("#node_5 input");
    control.setCustomValidity = () => {};
    control.value = "0.4";
    control.dispatchEvent(new window.Event("input"));
    const wire = connectionManager.connections[0];
    connectionManager.removeConnection(wire);
    connectionManager.startConnection(wire.fromSocket);
    connectionManager.completeConnection(wire.toSocket);
    const cards = graphCards(modelState.getGraph());
    assert.equal(cards.layers[3].params.p, 0.4);
    assert.equal(cards.connections.at(-1).inputIndex, 1);
    spawnNode("Linear", 0, 0);
    spawnNode("Linear", 0, 0);
    assert.equal(modelState.nodes.size, 6);
    assert.equal(readGraph(graphXML(graphCards(modelState.getGraph()))).nodes.length, 6);
});
