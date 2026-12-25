import { graphPoint } from "../CanvasView.js";
// components/nodes/NodeManager.js
import { BADGE_MAP, DEFAULT_PARAMS, LAYER_CATALOG } from '../Constants.js';
import { PARAM_TYPES, ROLE } from "../../constants/LayerHelpers.js";
import { connectionManager } from './ConnectionManager.js';
import { modelState } from "../ModelState.js";
import { createParamControl } from "./ParamInputs.js";

let nodeIdCounter = 1;

export function spawnNode(type, x, y) {
    const viewport = document.getElementById("graphViewport");
    if (!viewport) return;

    let id, name;
    do {
        id = `node_${nodeIdCounter}`;
        name = `${type.toLowerCase()}_${nodeIdCounter++}`;
    } while (modelState.nodes.has(id) || Array.from(modelState.nodes.values()).some(node => node.name === name));
    const data = {id, name, type, x, y, params: structuredClone(DEFAULT_PARAMS[type])};
    viewport.appendChild(renderNode(data));
    modelState.addNode(data);
    updateLayerCount();
    window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
}

function renderNode({id, name, type, x, y, params}) {

    const badgeClass = BADGE_MAP[type] || "badge-linear";
    const shortCode = LAYER_CATALOG[type]?.code || type.substring(0, 2).toUpperCase();


    const node = document.createElement("div");
    node.className = "graph-node";
    node.id = id;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.innerHTML = `
        <div class="socket socket-input"></div>
        <div class="node-header">
            <div class="node-title-group">
                <span class="layer-icon-badge ${badgeClass}">${shortCode}</span>
                <button class="node-title"></button>
            </div>
            <button class="node-delete-btn" title="Remove layer">✕</button>
        </div>
        <div class="node-body"></div>
        <div class="socket socket-output"></div>
    `;

    const title = node.querySelector(".node-title");
    title.textContent = name;
    title.setAttribute("aria-label", "Inspect " + name);
    const body = node.querySelector(".node-body");
    for (const [paramName, spec] of Object.entries(LAYER_CATALOG[type].params)) {
        const control = createParamControl(paramName, spec, params[paramName]);
        if (!control) continue;
        const row = document.createElement("div");
        row.className = "node-param-row";

        const label = document.createElement("span");
        label.className = "node-param-label";
        label.textContent = paramName;

        row.append(label, control)
        body.appendChild(row);
    }
    if (body.children.length === 0) {
        const row = document.createElement("div");
        row.className = "node-param-row";

        const label = document.createElement("span");
        label.className = "node-param-label";
        label.textContent = "type";

        const val = document.createElement("span");
        val.className = "node-param-val";
        val.textContent = type;

        row.append(label, val);
        body.appendChild(row);
    }

    // Delete button handler (Fixed: passed `node` to remove wires)
    node.querySelector(".node-delete-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        connectionManager.removeNodeConnections(node);
        modelState.removeNode(id);
        node.remove();
        updateLayerCount();
        window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
    });

    node.querySelectorAll(".node-param-input").forEach(input => {
        input.addEventListener("mousedown", (e) => e.stopPropagation());
        input.addEventListener("click", (e) => e.stopPropagation());

        const eventName = input.tagName === "SELECT" ? "change" : "input";
        input.addEventListener(eventName, (e) => {
            const paramKey = e.target.dataset.param;
            const spec = LAYER_CATALOG[type].params[paramKey];
            const raw = e.target.value.trim();

            let value;
            if (raw === "") {
                if (spec.role === ROLE.OPTIONAL) {
                    value = spec.default;
                } else {
                    e.target.setCustomValidity("Required")
                    e.target.title = "Required";
                    e.target.classList.add("invalid")
                    return;
                }
            } else {
                try {
                    value = PARAM_TYPES[spec.type].parse(raw, spec);
                    if (value < spec.min || value > spec.max) throw new Error("Value outside the allowed range.");
                } catch (err) {
                    e.target.setCustomValidity(err.message);
                    e.target.title = err.message;
                    e.target.classList.add("invalid");
                    return
                }
            }
            e.target.setCustomValidity("");
            e.target.classList.remove("invalid");
            e.target.title = spec.description ?? "";

            modelState.nodes.get(id).params[paramKey] = value;
            window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
        });
    });

    enableNodeDrag(node);
    connectionManager.attachSocketListeners(node);
    return node;
}

export function restoreGraph(source) {
    // Build all controls and wire endpoints before replacing any live editor state.
    const elements = new Map(source.nodes.map(data => [data.id, renderNode(data)]));
    const wires = source.edges.map(edge =>
        connectionManager.createWire(elements.get(edge.fromNodeId), elements.get(edge.toNodeId)));
    const viewport = document.getElementById("graphViewport");
    const selector = document.getElementById("frameworkSelector");
    const nameInput = document.getElementById("modelNameInput");
    window.dispatchEvent(new CustomEvent("canvasDeselect"));
    connectionManager.clearAll();
    viewport.replaceChildren(...elements.values());
    connectionManager.svgLayer.append(...wires.map(wire => wire.groupEl));
    connectionManager.connections = wires;
    modelState.nodes = new Map(source.nodes.map(node => [node.id, node]));
    modelState.edges = source.edges.map(({fromNodeId, toNodeId}) => ({fromNodeId, toNodeId}));
    modelState.setModelName(source.modelName);
    modelState.setFramework(source.framework.id);
    nameInput.value = source.modelName;
    for (const option of selector.querySelectorAll("option")) option.selected = option.value === source.framework.id;
    nodeIdCounter = 1;
    updateLayerCount();
    for (const wire of wires) connectionManager.updateConnectionPath(wire);
    window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
    document.getElementById("btnResetView").click();
}

function enableNodeDrag(node) {
    let start, startNodeX, startNodeY;

    node.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || e.target.closest(".socket, .node-delete-btn")) return;

        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", finish, {once: true});
        start = graphPoint(e.clientX, e.clientY);
        node.classList.remove("dragged");
        startNodeX = parseFloat(node.style.left) || 0;
        startNodeY = parseFloat(node.style.top) || 0;

        node.style.zIndex = 50;
        e.preventDefault();
    });

    // Single unified mousemove handler (Fixed: combined movement & wire updating)
    function move(e) {
        const point = graphPoint(e.clientX, e.clientY);
        const dx = point.x - start.x;
        const dy = point.y - start.y;
        if (Math.hypot(dx, dy) > 3) node.classList.add("dragged");
        const x = startNodeX + dx;
        const y = startNodeY + dy;
        node.style.left = x + "px";
        node.style.top = y + "px";

        // Live update wires connected to this node using lowercase instance
        connectionManager.updateNodeConnections(node);
    }

    function finish() {
        window.removeEventListener("mousemove", move);
        node.style.zIndex = "";
        setTimeout(() => node.classList.remove("dragged"), 0);
        const data = modelState.nodes.get(node.id);
        if (data) {
            data.x = parseFloat(node.style.left);
            data.y = parseFloat(node.style.top);
            window.dispatchEvent(new CustomEvent("layerMoved"));
        }
    }
}

export function clearWorkspace() {
    connectionManager.clearAll();

    modelState.nodes.clear();
    modelState.edges = [];

    const viewport = document.getElementById("graphViewport");
    if (viewport) {
        viewport.replaceChildren();
    }
    nodeIdCounter = 1;
    updateLayerCount();
    window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
}

function updateLayerCount() {
    const viewport = document.getElementById("graphViewport");
    const count = viewport ? viewport.querySelectorAll(".graph-node").length : 0;
    const badge = document.getElementById("modelLayerCount");
    if (badge) {
        badge.textContent = `${count} ${count === 1 ? "Layer" : "Layers"}`;
    }
}
