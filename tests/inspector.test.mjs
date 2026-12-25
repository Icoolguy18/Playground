import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML, DOMParser } from "linkedom";
import { graphCards, graphXML } from "../frontend/util/graphCards.js";
import { modelState } from "../frontend/components/ModelState.js";
import { DEFAULT_PARAMS } from "../frontend/components/Constants.js";
import { EMITTERS } from "../frontend/emitters/registry.js";

const {window, document} = parseHTML(readFileSync(new URL("../frontend/playground.html", import.meta.url), "utf8"));
Object.assign(globalThis, {window, document, CustomEvent: window.CustomEvent});
window.Element.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 10, height: 10});
const { spawnNode, clearWorkspace } = await import("../frontend/components/nodes/NodeManager.js");
const { connectionManager } = await import("../frontend/components/nodes/ConnectionManager.js");
const { initInspector } = await import("../frontend/components/Inspector.js");
initInspector();

function connect(from, to) {
    connectionManager.startConnection(from.querySelector(".socket-output"));
    connectionManager.completeConnection(to.querySelector(".socket-input"));
}

test("Validation highlights a bad join, keeps graph exports enabled and updates on repair", () => {
    clearWorkspace();
    ["Input", "Flatten", "Linear"].forEach((type, i) => spawnNode(type, 10, i * 160));
    const [input, flat, linear] = document.querySelectorAll(".graph-node");
    connect(input, flat);
    connect(flat, linear);
    connect(input, linear);
    document.getElementById("btnValidate").click();
    const panel = document.getElementById("validation");
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /linear_3 expects 1 input but receives 2/);
    assert.ok(linear.classList.contains("graph-issue"));
    assert.equal(document.querySelectorAll(".connection.graph-issue").length, 2);
    assert.equal(document.querySelectorAll(".graph-export button:disabled").length, 0);
    document.getElementById("btnToggleCode").click();
    assert.equal(document.querySelectorAll(".graph-issue").length, 0);
    assert.equal(document.getElementById("exportBtn").disabled, true);
    document.querySelector('.pane-tabs [aria-controls="validation"]').click();
    connectionManager.removeConnection(connectionManager.connections.at(-1));
    assert.match(panel.textContent, /Graph checks passed/);
    assert.equal(document.querySelectorAll(".graph-issue").length, 0);
    document.getElementById("btnToggleCode").click();
    assert.equal(document.getElementById("exportBtn").disabled, false);
    document.getElementById("closePane").click();
    clearWorkspace();
});

test("inspector updates when wired, selects an edge and closes on removal", () => {
    spawnNode("Input", 10, 20);
    spawnNode("Conv2d", 300, 30);
    const [input, conv] = document.querySelectorAll(".graph-node");
    const panel = document.getElementById("inspector");
    conv.click();
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /Unknown/);
    const links = panel.querySelectorAll("a");
    assert.match(links[0].href, /docs\.pytorch\.org/);
    assert.equal(links[1].href, "https://www.tensorflow.org/api_docs/python/tf/keras/layers/Conv2D");
    assert.ok(conv.classList.contains("active"));
    const pane = document.getElementById("detailsPane");
    const code = document.getElementById("codeDrawer");
    document.getElementById("btnToggleCode").click();
    assert.equal(code.hidden, false);
    assert.equal(document.getElementById("copyBtn").disabled, true);
    assert.equal(document.getElementById("exportBtn").disabled, true);
    assert.doesNotMatch(code.textContent, /import torch/);
    assert.equal(panel.hidden, true);
    document.querySelector('[aria-controls="inspector"]').click();
    assert.equal(panel.hidden, false);
    document.querySelector('[aria-label="Close Info tab"]').click();
    assert.equal(code.hidden, false);
    conv.querySelector(".node-title").click();
    document.querySelector('[aria-label="Close Code tab"]').click();
    assert.equal(panel.hidden, false);
    document.getElementById("closePane").click();
    assert.equal(pane.hidden, true);
    assert.ok(conv.classList.contains("active"));
    conv.click();
    assert.equal(pane.hidden, false);
    connect(input, conv);
    assert.match(panel.textContent, /Trainable896/);
    assert.match(panel.textContent, /32 × 222 × 222/);
    const wire = connectionManager.connections[0];
    wire.hitEl.dispatchEvent(new window.Event("click", {bubbles: true}));
    assert.match(panel.textContent, /Frominput_1Toconv2d_2/);
    assert.equal(panel.querySelectorAll("a")[1].href, "https://www.tensorflow.org/guide/keras/functional_api");
    assert.equal(conv.classList.contains("active"), false);
    document.getElementById("btnToggleCode").click();
    assert.equal(document.getElementById("codeFormatBadge").textContent, "PyTorch 2.x");
    assert.equal(document.getElementById("exportBtn").disabled, false);
    assert.match(code.textContent, /import torch/);
    document.dispatchEvent(Object.assign(new window.Event("keydown"), {key:"Escape"}));
    assert.equal(pane.hidden, true);
    assert.ok(wire.groupEl.classList.contains("selected"));
    wire.hitEl.dispatchEvent(new window.Event("click", {bubbles: true}));
    assert.equal(panel.hidden, false);
    connectionManager.removeConnection(wire);
    assert.equal(panel.hidden, true);
    conv.click();
    clearWorkspace();
    assert.equal(panel.hidden, true);
});

test("graph preserves positions, parameter reuse, unknown shapes and XML text", () => {
    clearWorkspace();
    modelState.setModelName("A&B <test>");
    modelState.setFramework("keras_3");
    ["Input", "BatchNorm2d", "Flatten", "Linear", "Conv2d"].forEach((type,i) => spawnNode(type, i*250, 20));
    const nodes = document.querySelectorAll(".graph-node");
    for (let i = 1; i < 4; i++) connect(nodes[i-1], nodes[i]);
    const graph = graphCards(modelState.getGraph());
    assert.deepEqual(JSON.parse(JSON.stringify(graph)), graph);
    assert.deepEqual(graph.layers[1].parameters, {trainable:6, reusedAcrossPositions:6, sharedAcrossLayers:0});
    assert.equal(graph.layers[3].parameters.trainable, (3*224*224+1)*10);
    assert.equal(graph.layers[3].parameters.reusedAcrossPositions, 0);
    assert.match(graph.layers[3].documentation, /keras.io.*dense/);
    assert.equal(graph.layers[0].tensorflowDocumentation, "https://www.tensorflow.org/api_docs/python/tf/keras/Input");
    assert.equal(graph.layers[3].tensorflowDocumentation, "https://www.tensorflow.org/api_docs/python/tf/keras/layers/Dense");
    assert.equal(graph.layers[4].parameters.trainable, null);
    // Linkedom exposes its serializer on the element.
    globalThis.XMLSerializer = class { serializeToString(el) { return el.toString(); } };
    const xml = new DOMParser().parseFromString(graphXML(graph), "application/xml");
    assert.equal(xml.querySelector("modelName").textContent, graph.modelName);
    assert.equal(xml.querySelector("layout").textContent, "channels_last");
    assert.equal(xml.querySelectorAll("connection").length, 3);
    assert.equal(xml.querySelectorAll("layer")[1].querySelector("x").textContent, "250");
    assert.equal(xml.querySelector("connection fromNodeId").textContent, "node_1");
    assert.equal(xml.querySelector("connection inputIndex").textContent, "0");
    assert.equal(xml.querySelector("layer:last-child trainable").getAttribute("kind"), "null");
});

test("graph exports preserve both incoming wires on linear_7 before validation", () => {
    clearWorkspace();
    modelState.setFramework("keras_3");
    // Reproduce the branch order in the supplied customModel XML.
    const types = ["Input", "Linear", "Conv2d", "Conv2d", "Flatten", "Linear", "Linear", "Softmax"];
    const ids = [1, 3, 4, 5, 6, 7, 8, 9];
    types.forEach((type, i) => {
        const id = ids[i];
        modelState.addNode({
            id: "node_" + id, type, name: type.toLowerCase() + "_" + id,
            params: DEFAULT_PARAMS[type], x: 0, y: 0
        });
    });
    for (const [from, to] of [[1,3], [1,4], [4,5], [5,6], [3,8], [6,7], [7,9], [8,7]]) {
        modelState.addEdge("node_" + from, "node_" + to);
    }
    const cards = () => graphCards(modelState.getGraph());
    const incoming = graph => graph.connections.filter(edge => edge.to === "linear_7")
        .map(edge => [edge.from, edge.inputIndex]);
    const snapshot = cards();
    assert.deepEqual(incoming(snapshot), [["flatten_6", 0], ["linear_8", 1]]);
    assert.equal(snapshot.layout, "channels_last");
    assert.deepEqual(snapshot.layers[1].outputShape, [224, 224, 10]);
    assert.equal(snapshot.layers[1].parameters.trainable, 40);
    assert.equal(snapshot.layers[1].parameters.reusedAcrossPositions, 40);
    assert.equal(snapshot.layers[2].parameters.trainable, 896);
    assert.equal(snapshot.layers[4].outputShape[0], 1548800);
    assert.deepEqual(snapshot.connections.find(edge => edge.from === "linear_8").shape, [224,224,10]);
    modelState.setFramework("pytorch_2");
    const torch = cards();
    assert.deepEqual(torch.layers[1].outputShape, [3,224,10]);
    assert.equal(torch.layers[1].parameters.trainable, 2250);
    assert.deepEqual(torch.layers[0].params.shape, snapshot.layers[0].params.shape);
    modelState.setFramework("keras_3");
    for (const emitter of Object.values(EMITTERS)) {
        const {code, issues} = emitter.preview(modelState.getGraph());
        assert.equal(code, null);
        assert.deepEqual(issues.map(issue => issue.code), ["input-count"]);
        assert.deepEqual(issues[0].nodeIds, ["node_7"]);
        assert.match(issues[0].message, /linear_7 expects 1 input but receives 2 from flatten_6, linear_8/);
    }
    modelState.removeEdge("node_6", "node_7");
    assert.deepEqual(incoming(cards()), [["linear_8", 0]]);
    modelState.addEdge("node_6", "node_7");
    assert.deepEqual(incoming(cards()), [["linear_8", 0], ["flatten_6", 1]]);
    assert.equal(snapshot.connections.length, 8);
    clearWorkspace();
});
