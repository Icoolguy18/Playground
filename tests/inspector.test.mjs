import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML, DOMParser } from "linkedom";
import { graphCards, graphXML } from "../frontend/util/graphCards.js";
import { modelState } from "../frontend/components/ModelState.js";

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
    assert.equal(xml.querySelectorAll("connection").length, 3);
    assert.equal(xml.querySelectorAll("layer")[1].querySelector("x").textContent, "250");
    assert.equal(xml.querySelector("connection fromNodeId").textContent, "node_1");
    assert.equal(xml.querySelector("layer:last-child trainable").getAttribute("kind"), "null");
});
