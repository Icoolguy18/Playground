import { initGraphImport } from "./components/GraphImport.js";
import { codeDrawer } from './components/CodeDrawer.js';
import { initDragAndDrop } from './components/LayerDragAndDrop.js';
import { initComponentBrowser } from "./components/ComponentBrowser.js";
import { spawnNode, clearWorkspace } from './components/nodes/NodeManager.js';
import { modelState } from "./components/ModelState.js";
import { initCanvasView, graphPoint } from "./components/CanvasView.js";
import { connectionManager } from "./components/nodes/ConnectionManager.js";
import { initInspector } from "./components/Inspector.js";


initCanvasView(modelState, connectionManager);

const togglePaletteBtn = document.getElementById("btnTogglePalette");
if (togglePaletteBtn) {
    togglePaletteBtn.addEventListener("click", () => {
        const collapsed = document.getElementById("layerPalette").classList.toggle("collapsed");
        togglePaletteBtn.setAttribute("aria-expanded", String(!collapsed));
    });
}

initComponentBrowser(type => {
    const canvas = document.getElementById("canvasContainer");
    const viewport = document.getElementById("graphViewport");
    const count = viewport.querySelectorAll(".graph-node").length;

    const offset = (count % 6) * 24;

    const rect = canvas.getBoundingClientRect();
    const point = graphPoint(rect.left + 40, rect.top + 40);
    spawnNode(type, point.x + offset, point.y + offset);
});

initDragAndDrop((type, x, y) => {
    spawnNode(type, x, y);
});

const btnClear = document.getElementById("btnClear");
if (btnClear) {
    btnClear.addEventListener("click", clearWorkspace);
}

const frameworkSelector = document.getElementById("frameworkSelector");
if (frameworkSelector) {
    frameworkSelector.addEventListener("change", (e) => {
        modelState.setFramework(e.target.value);
        codeDrawer.refreshCode()
    });
}

const modelNameInput = document.getElementById("modelNameInput");
if (modelNameInput) {
    modelState.setModelName(modelNameInput.value.trim());
    modelNameInput.addEventListener("change", (e) => {
        modelState.setModelName(e.target.value.trim());
        window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
    })
}

initInspector();
initGraphImport();

window.addEventListener("modelGraphUpdated", () => {
    if (!codeDrawer.drawer.hidden) {
        codeDrawer.refreshCode();
    }
});
