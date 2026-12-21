import { TopologicalSort } from "../util/graphHelpers.js";

let scale = 1;

export function graphPoint(clientX, clientY) {
    const origin = document.getElementById("graphViewport").getBoundingClientRect();
    return {x: (clientX - origin.left) / scale, y: (clientY - origin.top) / scale};
}

export function alignLayers(nodes, edges) {
    const depths = new Map();
    const rows = [];
    function append(node, depth) {
        depths.set(node.id, depth);
        (rows[depth] ??= []).push(node);
    }

    for (const node of TopologicalSort(nodes, edges)) {
        const parents = edges.filter(edge => edge.toNodeId === node.id);
        const depth = Math.max(0, ...parents.map(edge => depths.get(edge.fromNodeId) + 1));
        append(node, depth);
    }
    // Cycles have no topological order. Keep their nodes visible in creation order.
    for (const node of nodes) {
        if (!depths.has(node.id)) append(node, rows.length);
    }

    const widths = rows.map(row => row.reduce((sum, node) => sum + node.width + 48, -48));
    const widest = Math.max(0, ...widths);
    let y = 24;
    rows.forEach((row, index) => {
        let x = 24 + (widest - widths[index]) / 2;
        for (const node of row) {
            node.x = x;
            node.y = y;
            x += node.width + 48;
        }
        y += Math.max(...row.map(node => node.height)) + 64;
    });
}

export function initCanvasView(state, connections) {
    const canvas = document.getElementById("canvasContainer");
    const stage = document.getElementById("graphStage");
    const plus = document.getElementById("btnZoomIn");
    const minus = document.getElementById("btnZoomOut");
    const centre = document.getElementById("btnResetView");
    const align = document.getElementById("btnAutoLayout");
    const level = document.getElementById("zoomLevel");

    function measure() {
        return Array.from(state.nodes.values(), node => {
            const el = document.getElementById(node.id);
            return {...node, el, width: el.offsetWidth, height: el.offsetHeight};
        });
    }

    const page = document.getElementById("graphPage");
    let left = 0;
    let top = 0;
    let pan = null;

    function render() {
        stage.style.left = left + "px";
        stage.style.top = top + "px";
        stage.style.transform = "scale(" + scale + ")";
        let spacing = 24 * scale;
        while (spacing < 12) spacing *= 2;
        canvas.style.backgroundSize = spacing + "px " + spacing + "px";
        canvas.style.backgroundPosition = left + "px " + top + "px";
        level.textContent = Math.max(1, Math.round(scale * 100)) + "%";
        plus.disabled = scale >= 2;
        minus.disabled = scale <= 0.1;
    }

    function bounds() {
        const nodes = measure();
        if (!nodes.length) return null;
        const x = Math.min(...nodes.map(n => n.x)) - 32;
        const y = Math.min(...nodes.map(n => n.y)) - 32;
        const width = Math.max(...nodes.map(n => n.x + n.width)) + 32 - x;
        const height = Math.max(...nodes.map(n => n.y + n.height)) + 32 - y;
        return {x, y, width, height};
    }

    function updatePage() {
        const box = bounds();
        page.hidden = !box;
        if (box) {
            for (const key of ["width", "height"]) page.style[key] = box[key] + "px";
            page.style.left = box.x + "px";
            page.style.top = box.y + "px";
        }
        return box;
    }

    function frame() {
        const box = updatePage();
        if (!box) {
            scale = 1;
            left = top = 0;
        } else {
            scale = Math.min(1, Math.max(1, canvas.clientWidth - 24) / box.width,
                Math.max(1, canvas.clientHeight - 24) / box.height);
            left = canvas.clientWidth / 2 - (box.x + box.width / 2) * scale;
            top = canvas.clientHeight / 2 - (box.y + box.height / 2) * scale;
        }
        render();
    }

    // Keep the graph coordinate under the zoom anchor stationary.
    function zoom(factor, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
        const next = Math.min(2, Math.max(Math.min(scale, 0.1), scale * factor));
        left = x - (x - left) * next / scale;
        top = y - (y - top) * next / scale;
        scale = next;
        render();
    }

    canvas.addEventListener("pointerdown", event => {
        if (pan || event.button !== 0 || event.target.closest(".graph-node, .connection")) return;
        event.preventDefault();
        canvas.setPointerCapture(event.pointerId);
        pan = {id: event.pointerId, x: event.clientX, y: event.clientY, left, top, moved: false};
    });
    canvas.addEventListener("pointermove", event => {
        if (!pan || pan.id !== event.pointerId) return;
        const dx = event.clientX - pan.x;
        const dy = event.clientY - pan.y;
        if (!pan.moved && Math.hypot(dx, dy) < 4) return;
        pan.moved = true;
        canvas.classList.add("panning");
        left = pan.left + dx;
        top = pan.top + dy;
        render();
    });
    function endPan(event) {
        if (!pan || pan.id !== event.pointerId) return;
        const click = event.type === "pointerup" && !pan.moved;
        pan = null;
        canvas.classList.remove("panning");
        if (click) window.dispatchEvent(new CustomEvent("canvasDeselect"));
    }
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        canvas.addEventListener(type, endPan);
    }

    canvas.addEventListener("wheel", event => {
        if (event.target.closest("input, select")) return;
        event.preventDefault();
        if (pan) return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
        if (event.ctrlKey || event.metaKey) {
            const rect = canvas.getBoundingClientRect();
            zoom(Math.exp(-event.deltaY * unit * 0.002), event.clientX - rect.left, event.clientY - rect.top);
        } else {
            left -= (event.deltaX || (event.shiftKey ? event.deltaY : 0)) * unit;
            if (!event.shiftKey) top -= event.deltaY * unit;
            render();
        }
    }, {passive: false});

    plus.addEventListener("click", () => zoom(1.25));
    minus.addEventListener("click", () => zoom(0.8));
    centre.addEventListener("click", frame);
    align.addEventListener("click", () => {
        const nodes = measure();
        alignLayers(nodes, state.edges);
        for (const {id, el, x, y} of nodes) {
            Object.assign(state.nodes.get(id), {x, y});
            el.style.left = x + "px";
            el.style.top = y + "px";
        }
        for (const wire of connections.connections) connections.updateConnectionPath(wire);
        frame();
    });

    function updateControls() {
        align.disabled = !state.nodes.size;
        if (align.disabled) frame();
        else updatePage();
    }
    window.addEventListener("layerMoved", updatePage);
    window.addEventListener("modelGraphUpdated", updateControls);
    updateControls();
}
