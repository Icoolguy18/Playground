// main.js
import { codeDrawer } from './components/CodeDrawer.js';
import { initDragAndDrop } from './components/LayerDragAndDrop.js';
import { initComponentBrowser } from "./components/ComponentBrowser.js";
import { spawnNode, clearWorkspace } from './components/nodes/NodeManager.js';
import { modelState } from "./components/ModelState.js";
import { initInspector } from "./components/Inspector.js";


const togglePaletteBtn = document.getElementById("btnTogglePalette");
if (togglePaletteBtn) {
    togglePaletteBtn.addEventListener("click", () => {
        document.getElementById("layerPalette").classList.toggle("collapsed");
    });
}

initComponentBrowser(type => {
    const canvas = document.getElementById("canvasContainer");
    const viewport = document.getElementById("graphViewport");
    const count = viewport.querySelectorAll(".graph-node").length;

    const offset = (count % 6) * 24;

    const x = Math.max(10, Math.min(
            40 + offset, canvas.clientWidth - 230
        ));

    const y = Math.max(10,
        Math.min(
            100 + offset, canvas.clientHeight - 180
        ));

    spawnNode(type, canvas.scrollLeft + x, canvas.scrollTop + y);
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
        codeDrawer.refreshCode()
    })
}

initInspector();

window.addEventListener("modelGraphUpdated", () => {
    if (!codeDrawer.drawer.hidden) {
        codeDrawer.refreshCode();
    }
});
