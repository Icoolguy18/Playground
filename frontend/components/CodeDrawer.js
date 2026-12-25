import { modelState } from "./ModelState.js";
import { EMITTERS } from "../emitters/registry.js";


export const codeDrawer = new class CodeDrawer {
    constructor() {
        this.drawer = document.getElementById("codeDrawer");
        this.copyBtn = document.getElementById("copyBtn");
        this.exportBtn = document.getElementById("exportBtn");
        this.refreshBtn = document.getElementById("refreshBtn");

        this.codeOutput = document.getElementById("codeOutput")
            .querySelector("code") || document.getElementById("codeOutput");

        this.initListeners();
    }

    initListeners() {
        this.exportBtn.addEventListener("click", () =>{
            const text = this.codeOutput.textContent;
            const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
            const url = URL.createObjectURL(blob);

            const a = document.createElement("a");
            a.href = url;
            a.download = `${modelState.modelName || "customModel"}.py`
            document.body.appendChild(a);
            a.click();

            document.body.removeChild(a);
            URL.revokeObjectURL(url)
        });
        this.copyBtn.addEventListener("click", () =>{
           const text = this.codeOutput.textContent;
           navigator.clipboard.writeText(text).then(()=> {
               const originalText = this.copyBtn.textContent;
               this.copyBtn.textContent = "Copied";
               setTimeout(()=> {
                   this.copyBtn.textContent = originalText;

               }, 1500);
           }).catch(err => {
               console.warn("Failed to copy to clipboard: " + err);
           });
        });
        this.refreshBtn.addEventListener("click", () =>{
            this.refreshCode()
        });
    }

    refreshCode(){
        const graph = modelState.getGraph();
        const { framework } = graph;
        document.getElementById("codeFormatBadge").textContent = framework.name + " " + framework.version;
        const emitter = EMITTERS[framework.id];
        const {code, issues} = emitter ? emitter.preview(graph) : {
            code: null, issues: [{message: `No emitter for ${framework.name}.`}]
        };
        this.copyBtn.disabled = this.exportBtn.disabled = code === null;
        this.codeOutput.classList.toggle("blocked", code === null);
        this.codeOutput.textContent = code ?? [
            "Python export unavailable", "", ...issues.map(issue => issue.message)
        ].join("\n");
    }
}
