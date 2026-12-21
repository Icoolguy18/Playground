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

    const id = `node_${nodeIdCounter}`;
    const name = `${type.toLowerCase()}_${nodeIdCounter}`;
    nodeIdCounter++;

    const badgeClass = BADGE_MAP[type] || "badge-linear";
    const shortCode = LAYER_CATALOG[type]?.code || type.substring(0, 2).toUpperCase();
    const params = {...(DEFAULT_PARAMS[type] || {})};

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
                <button class="node-title" aria-label="Inspect ${name}">${name}</button>
            </div>
            <button class="node-delete-btn" title="Remove layer">✕</button>
        </div>
        <div class="node-body"></div>
        <div class="socket socket-output"></div>
    `;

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
    modelState.addNode({id, type, name, params, x, y});
    viewport.appendChild(node);
    connectionManager.attachSocketListeners(node);
    updateLayerCount();
    window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
}

function enableNodeDrag(node) {
    let isDragging = false;
    let start, startNodeX, startNodeY;

    node.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || e.target.closest(".socket, .node-delete-btn")) return;

        isDragging = true;
        start = graphPoint(e.clientX, e.clientY);
        node.classList.remove("dragged");
        startNodeX = parseFloat(node.style.left) || 0;
        startNodeY = parseFloat(node.style.top) || 0;

        node.style.zIndex = 50;
        e.preventDefault();
    });

    // Single unified mousemove handler (Fixed: combined movement & wire updating)
    window.addEventListener("mousemove", (e) => {
        if (!isDragging) return;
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
    });

    window.addEventListener("mouseup", () => {
        if (!isDragging) return;
        isDragging = false;
        node.style.zIndex = "";
        setTimeout(() => node.classList.remove("dragged"), 0);
        const data = modelState.nodes.get(node.id);
        if (data) {
            data.x = parseFloat(node.style.left);
            data.y = parseFloat(node.style.top);
            window.dispatchEvent(new CustomEvent("layerMoved"));
        }
    });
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
