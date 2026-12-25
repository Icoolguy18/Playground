import { codeDrawer } from "./CodeDrawer.js";
import { EMITTERS } from "../emitters/registry.js";
import { modelState } from "./ModelState.js";
import { connectionManager } from "./nodes/ConnectionManager.js";
import { graphCards, graphXML } from "../util/graphCards.js";

function downloadGraph(format) {
    const graph = graphCards(modelState.getGraph());
    const content = format === "json" ? JSON.stringify(graph, null, 2) : graphXML(graph);
    const blob = new Blob([content], {type: `application/${format};charset=utf-8`});
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = (graph.modelName.replace(/[^\w.-]+/g, "_") || "model") + "." + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function element(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}

function documentationLink(name, url) {
    if (!url) return element("span", name + " mapping unavailable");
    const link = element("a", name + " documentation ↗");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
}

function renderCard(body, card, framework) {
    const fields = document.createElement("dl");
    function row(name, value) {
        const display = Array.isArray(value) ? value.join(" × ") : value;
        fields.append(element("dt", name), element("dd", display ?? "Unknown"));
    }
    if (card.type) {
        if (card.inputShapes) {
            card.inputShapes.forEach((shape, i) => row(`Input ${i + 1}`, shape));
        } else if (card.type !== "Input") row("Input shape", card.inputShape);
        row("Output shape", card.outputShape);
        row("Trainable", card.parameters.trainable?.toLocaleString());
        row("Reused across positions", card.parameters.reusedAcrossPositions?.toLocaleString());
        row("Shared across layers", card.parameters.sharedAcrossLayers);
        for (const [key, value] of Object.entries({...card.params, ...card.inferred})) {
            row(key === "shape" ? "Canvas shape" : key, value ?? "Default");
        }
    } else {
        row("From", card.from);
        row("To", card.to);
        row("Destination input", card.inputIndex + 1);
        row("Tensor shape", card.shape);
    }
    const primary = framework.id === "keras_3" ? "Keras" : framework.name;
    body.replaceChildren(
        element("small", card.type ? "LAYER / " + card.type : "CONNECTION"),
        element("h2", card.name ?? "Tensor flow"),
        element("p", card.description), fields,
        element("p", `Image tensors use ${framework.layout === "channels_last" ? "H × W × C" : "C × H × W"} without the batch dimension.`),
        documentationLink(primary, card.documentation),
        document.createElement("br"),
        documentationLink("TensorFlow", card.tensorflowDocumentation)
    );
}

function refreshValidation() {
    const panel = document.getElementById("validation");
    const viewport = document.getElementById("graphViewport");
    for (const el of document.querySelectorAll(".graph-issue")) el.classList.remove("graph-issue");
    if (panel.hidden) return;

    const graph = modelState.getGraph();
    const {plan, issues} = EMITTERS[graph.framework.id].prepare(graph);
    panel.replaceChildren(element("h2", plan ? "Graph checks passed" : "Python export unavailable"));
    if (!issues.length) {
        panel.append(element("p", "The graph passes structural checks. Tensor shapes still depend on the selected framework."));
    }
    for (const issue of issues) {
        const item = element("article", "");
        item.append(element("strong", issue.severity === "warning" ? "Warning" : "Error"),
            element("p", issue.message));
        panel.append(item);
        for (const id of issue.nodeIds) {
            const node = document.getElementById(id);
            if (node && viewport.contains(node)) node.classList.add("graph-issue");
        }
        for (const wire of connectionManager.connections) {
            if (["input-count", "input-slot", "unresolved-shape"].includes(issue.code)) {
                if (issue.nodeIds.includes(wire.toNode.id)) wire.groupEl.classList.add("graph-issue");
            } else if (issue.code === "cycle" && issue.nodeIds.includes(wire.fromNode.id)
                && issue.nodeIds.includes(wire.toNode.id)) {
                wire.groupEl.classList.add("graph-issue");
            }
        }
    }
}

function initPane() {
    const pane = document.getElementById("detailsPane");
    const tabs = [...pane.querySelectorAll("button[aria-controls]")];
    const content = tab => document.getElementById(tab.getAttribute("aria-controls"));

    function show(id) {
        pane.hidden = !id;
        for (const tab of tabs) {
            const panel = content(tab);
            const active = panel.id === id;
            if (!id || active) tab.parentElement.hidden = !id;
            tab.setAttribute("aria-pressed", String(active));
            panel.hidden = !active;
        }
        if (id === "codeDrawer") codeDrawer.refreshCode();
        refreshValidation();
    }

    function close(id) {
        const tab = tabs.find(item => content(item).id === id);
        tab.parentElement.hidden = true;
        if (!content(tab).hidden) {
            const next = tabs.find(item => !item.parentElement.hidden);
            show(next ? content(next).id : null);
        }
    }

    for (const tab of tabs) {
        tab.addEventListener("click", () => show(content(tab).id));
        tab.nextElementSibling.addEventListener("click", () => close(content(tab).id));
    }
    document.getElementById("btnToggleCode").addEventListener("click", () => show("codeDrawer"));
    document.getElementById("btnValidate").addEventListener("click", () => show("validation"));
    window.addEventListener("modelGraphUpdated", refreshValidation);
    document.getElementById("frameworkSelector").addEventListener("change", refreshValidation);
    document.getElementById("closePane").addEventListener("click", () => show(null));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") show(null);
    });
    return {show, close};
}

export function initInspector() {
    const pane = initPane();
    const panel = document.getElementById("inspector");
    const viewport = document.getElementById("graphViewport");
    let selection = null;

    function clear() {
        viewport.querySelector(".active")?.classList.remove("active");
        selection = null;
        pane.close("inspector");
    }

    function refresh() {
        if (!selection) return;
        const graph = graphCards(modelState.getGraph());
        const card = selection.id
            ? graph.layers.find(layer => layer.id === selection.id)
            : graph.connections.find(edge => edge.fromNodeId === selection.fromNodeId &&
                edge.toNodeId === selection.toNodeId);
        if (!card) return clear();
        renderCard(panel.querySelector("div"), card, modelState.framework);
    }

    function inspect(target) {
        viewport.querySelector(".active")?.classList.remove("active");
        selection = target;
        if (target.id) {
            connectionManager.clearSelection();
            document.getElementById(target.id).classList.add("active");
        }
        pane.show("inspector");
        refresh();
    }

    viewport.addEventListener("click", event => {
        const node = event.target.closest(".graph-node");
        if (!node || node.classList.contains("dragged") || event.target.closest(".socket, .node-delete-btn")) return;
        inspect({id: node.id});
    }, true);
    window.addEventListener("inspectConnection", event => inspect(event.detail));
    window.addEventListener("modelGraphUpdated", refresh);
    document.getElementById("frameworkSelector").addEventListener("change", refresh);
    window.addEventListener("canvasDeselect", clear);
    for (const button of document.querySelectorAll(".graph-export button")) {
        button.addEventListener("click", () => downloadGraph(button.dataset.format));
    }
}
