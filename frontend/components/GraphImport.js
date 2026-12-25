import {readGraph, MAX_BYTES} from "../util/graphImport.js";
import {EMITTERS} from "../emitters/registry.js";
import {restoreGraph} from "./nodes/NodeManager.js";

export function initGraphImport() {
    const button = document.getElementById("btnImportGraph");
    const picker = document.getElementById("graphFile");
    const dialog = document.getElementById("graphPreview");
    const message = document.getElementById("importSummary");
    const apply = document.getElementById("confirmImport");
    let candidate = null;
    button.addEventListener("click", () => picker.click());
    picker.addEventListener("change", async () => {
        const file = picker.files[0];
        if (!file) return;
        picker.value = "";
        button.disabled = true;
        candidate = null;
        try {
            if (file.size > MAX_BYTES) throw new Error("Graph exceeds 5 MiB.");
            const source = readGraph(await file.text());
            const {issues, plan} = EMITTERS[source.framework.id].prepare(source);
            const details = issues.slice(0, 5).map(issue => issue.message);
            if (!plan) details.unshift("Open as a draft. Fix these issues before exporting Python.");
            message.textContent = [
                `${source.modelName} · ${source.framework.name}`,
                `${source.nodes.length} layers · ${source.edges.length} connections`,
                ...details, "This replaces the current canvas. Export any changes you want to keep first."
            ].join("\n");
            candidate = source;
        } catch (error) {
            message.textContent = "Cannot import graph. " + error.message;
        } finally {
            button.disabled = false;
        }
        apply.hidden = !candidate;
        dialog.showModal();
    });
    dialog.addEventListener("close", () => { candidate = null; });
    apply.addEventListener("click", () => {
        if (!candidate) return;
        restoreGraph(candidate);
        dialog.close();
    });
}
