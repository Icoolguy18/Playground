import {buildPlan} from "./planBuilder.js";
import {buildGraphIR} from "../graph/graphIR.js";
import {validIdentifier} from "../graph/identifiers.js";
import {validateGraph} from "../graph/validateGraph.js";
import {FRAMEWORK_MAP} from "../constants/FrameworkMap.js";

export class Emitter {
    constructor(framework) { this.framework = framework; }

    generate(source) {
        const {code, issues} = this.preview(source);
        if (code === null) throw new Error(issues.map(issue => issue.message).join("\n"));
        return code;
    }

    prepare(source) {
        const graph = buildGraphIR(source);
        const issues = validateGraph(graph);
        if (!validIdentifier(graph.modelName)) {
            issues.push({code: "model-name", severity: "error", nodeIds: [],
                message: "Rename the model using a valid Python identifier before exporting code."});
        }
        const inputs = graph.nodes.filter(node => node.type === "Input");
        if (inputs.length > 1) {
            issues.push({code: "multiple-inputs", severity: "error", nodeIds: inputs.map(n => n.id),
                message: "Python export currently supports one Input layer."});
        }
        // A multi-output graph can be valid, but these emitters would discard branches.
        if (issues.some(i => i.severity === "error" || i.code === "multiple-outputs")) {
            return {plan: null, issues};
        }
        for (const node of graph.nodes) {
            const mapping = FRAMEWORK_MAP[this.framework.id]?.[node.type];
            if (node.type !== "Input" && (!mapping || (mapping.invocation && !this.mergeCalls?.[mapping.invocation]))) {
                issues.push({code: "unsupported", severity: "error", nodeIds: [node.id],
                    message: `${this.framework.name} export does not yet support ${node.type}.`});
            }
        }
        if (issues.some(i => i.severity === "error")) return {plan: null, issues};
        const plan = buildPlan(graph, this.framework);
        if (plan.issues.length) {
            issues.push(...plan.issues);
            return {plan: null, issues};
        }
        return {graph, plan, issues};
    }

    preview(source) {
        const {graph, plan, issues} = this.prepare(source);
        if (!plan) return {code: null, issues};
        const body = this.render(plan, graph); // render may add warnings, so run it first
        const warnings = plan.warnings.map(w => `# Warning: ${w}`);
        return {code: [...warnings, body].join("\n"), issues};
    }

    formatKwargs(kwargs) { return kwargs.map(([k, v]) => `${k}=${v}`).join(", "); }

    render(plan, graph) { throw new Error(`${this.constructor.name}.render() is not implemented`); }
}
