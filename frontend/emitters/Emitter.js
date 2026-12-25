import {buildPlan} from "./planBuilder.js";
import {buildGraphIR} from "../graph/graphIR.js";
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
            if (node.type !== "Input" && !FRAMEWORK_MAP[this.framework.id]?.[node.type]) {
                issues.push({code: "unsupported", severity: "error", nodeIds: [node.id],
                    message: `${this.framework.name} export does not yet support ${node.type}.`});
            }
        }
        if (issues.some(i => i.severity === "error")) return {plan: null, issues};
        const plan = buildPlan(graph, this.framework);
        if (plan.warnings.length) {
            for (const message of plan.warnings) {
                issues.push({code: "unresolved-shape", severity: "error", message, nodeIds: []});
            }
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

    connectedSteps(plan) {
        return plan.steps.filter(step => step.type === "Input" || step.inputVar !== null);
    }

    outputVar(plan, steps) {
        const consumed = new Set(steps.map(step => step.inputVar));
        const sinks = steps.filter(step => step.type !== "Input" && !consumed.has(step.varName));
        if (sinks.length !== 1) {
            plan.warnings.push(sinks.length === 0
                ? "Model has no output layer"
                : `Model has ${sinks.length} output layers (${sinks.map(s => s.varName).join(", ")}); only one is supported`);
        }
        return sinks.at(-1)?.varName ?? null;
    }

    render(plan, graph) { throw new Error(`${this.constructor.name}.render() is not implemented`); }
}
