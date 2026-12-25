import {buildPlan} from "./planBuilder.js";
import {buildGraphIR} from "../graph/graphIR.js";

export class Emitter {
    constructor(framework) { this.framework = framework; }

    generate(source) {
        const graph = buildGraphIR(source);
        const plan = buildPlan(graph, this.framework);
        const body = this.render(plan, graph); // render may add warnings, so run it first
        const warnings = plan.warnings.map(w => `# Warning: ${w}`);
        return [...warnings, body].join("\n");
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
