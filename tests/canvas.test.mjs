import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import { alignLayers, graphPoint, initCanvasView } from "../frontend/components/CanvasView.js";

const edge = (fromNodeId, toNodeId) => ({fromNodeId, toNodeId});
const layer = id => ({id, width: 210, height: 90});

test("alignment centres branches and leaves space for the tallest sibling", () => {
    const [end, left, start, right] = ["end", "left", "start", "right"].map(layer);
    left.height = 220;
    const nodes = [end, left, start, right];
    const edges = [edge("start","left"), edge("start","right"), edge("left","end"), edge("right","end")];
    alignLayers(nodes, edges);
    assert.equal(start.x, end.x);
    assert.equal(left.y, right.y);
    assert.ok(left.x + left.width < right.x);
    assert.ok(start.y + start.height < left.y);
    assert.ok(left.y + left.height < end.y);
    const previous = structuredClone(nodes);
    alignLayers(nodes, edges);
    assert.deepEqual(nodes, previous);
});

test("cycles and disconnected layers remain visible after alignment", () => {
    const nodes = ["a","b","c"].map(layer);
    alignLayers(nodes, [edge("a","b"), edge("b","a")]);
    assert.equal(new Set(nodes.map(node => node.y)).size, 3);
});

test("toolbar changes the view separately from the saved layout and resets on clear", () => {
    const {window, document} = parseHTML(readFileSync(new URL("../frontend/playground.html", import.meta.url), "utf8"));
    Object.assign(globalThis, {window, document, CustomEvent: window.CustomEvent});
    const get = id => document.getElementById(id);
    const canvas = get("canvasContainer");
    Object.assign(canvas, {clientWidth: 800, clientHeight: 600});
    canvas.getBoundingClientRect = () => ({left: 100, top: 60});
    const viewport = get("graphViewport");
    const stage = get("graphStage");
    viewport.getBoundingClientRect = () => ({
        left: 100 + parseFloat(stage.style.left), top: 60 + parseFloat(stage.style.top)
    });
    canvas.setPointerCapture = () => {};
    const send = (type, fields) => canvas.dispatchEvent(Object.assign(new window.Event(type), fields));
    const state = {nodes: new Map(), edges: [edge("a","b")]};
    let redraws = 0;
    initCanvasView(state, {connections: [{}], updateConnectionPath() {redraws++;}});
    assert.equal(get("btnAutoLayout").disabled, true);
    for (const id of ["a","b"]) {
        const el = document.createElement("div");
        Object.assign(el, {id, offsetWidth: 210, offsetHeight: 90});
        viewport.append(el);
        state.nodes.set(id, {id, x: 30, y: 10});
    }
    const update = () => window.dispatchEvent(new window.Event("modelGraphUpdated"));
    update();
    get("btnZoomIn").click();
    assert.equal(get("zoomLevel").textContent, "125%");
    assert.deepEqual(graphPoint(125, 110), {x: 100, y: 100});
    get("btnZoomOut").click();
    assert.equal(get("zoomLevel").textContent, "100%");
    get("btnResetView").click();
    assert.equal(get("graphStage").style.left, "265px");
    assert.deepEqual(state.nodes.get("a"), {id: "a", x: 30, y: 10});
    let cleared = 0;
    window.addEventListener("canvasDeselect", () => cleared++);
    const pointer = (type, clientX, clientY) => send(type, {pointerId: 1, button: 0, clientX, clientY});
    pointer("pointerdown", 600, 400);
    pointer("pointermove", 100, 20);
    pointer("pointerup", 100, 20);
    assert.equal(cleared, 0);
    assert.equal(get("graphStage").style.left, "-235px");
    assert.equal(get("graphStage").style.top, "-135px");
    assert.equal(get("graphPage").style.left, "-2px");
    assert.equal(get("graphPage").style.width, "274px");
    get("btnZoomIn").click();
    assert.equal(get("graphStage").style.left, "-393.75px");
    get("btnZoomOut").click();
    assert.equal(get("graphStage").style.left, "-235px");
    send("wheel", {deltaX: -500, deltaY: -380});
    assert.equal(get("graphStage").style.left, "265px");
    pointer("pointerdown", 100, 100);
    pointer("pointerup", 100, 100);
    assert.equal(cleared, 1);
    const anchor = graphPoint(260, 220);
    send("wheel", {ctrlKey: true, deltaY: -130, clientX: 260, clientY: 220});
    assert.ok(Math.abs(graphPoint(260, 220).x - anchor.x) < 1e-8);
    assert.ok(Math.abs(graphPoint(260, 220).y - anchor.y) < 1e-8);
    send("wheel", {deltaX: 5000, deltaY: 4000});
    get("btnResetView").click();
    assert.equal(stage.style.left, "265px");
    assert.equal(stage.style.top, "245px");
    state.nodes.get("b").x = -560;
    window.dispatchEvent(new window.CustomEvent("layerMoved"));
    assert.equal(get("graphPage").style.left, "-592px");
    assert.equal(get("graphPage").style.width, "864px");
    assert.deepEqual(state.nodes.get("a"), {id: "a", x: 30, y: 10});
    get("btnAutoLayout").click();
    assert.equal(redraws, 1);
    assert.ok(state.nodes.get("b").y > state.nodes.get("a").y + 90);
    assert.equal(get("b").style.top, state.nodes.get("b").y + "px");
    get("btnZoomIn").click();
    state.nodes.clear();
    update();
    assert.equal(get("zoomLevel").textContent, "100%");
    assert.equal(get("graphPage").hidden, true);
});
