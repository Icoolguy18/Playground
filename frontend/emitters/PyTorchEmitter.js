import { Emitter } from "./Emitter.js";

const TORCH_ACTIVATIONS = {
    relu: v => `torch.relu(${v})`,
    sigmoid: v => `torch.sigmoid(${v})`,
    tanh: v => `torch.tanh(${v})`,
    softmax: v => `torch.softmax(${v}, dim=-1)`,
}

export class PyTorchEmitter extends Emitter {
    render(plan, graph) {
        const steps = this.connectedSteps(plan);
        const stepVars = new Set(steps.map(step => step.varName))

        const inputArg = steps.map(step => step.inputVar).find(v => v && !stepVars.has(v)) ?? "x";
        const initLines = [];
        const forwardLines = [];
        for (const step of steps) {
            initLines.push(`self.${step.varName} = ${step.className}(${this.formatKwargs(step.kwargs)})`);
            forwardLines.push(`${step.varName} = self.${step.varName}(${step.inputVar})`);
            if (step.activation) {
                const apply = TORCH_ACTIVATIONS[step.activation];
                if (apply) forwardLines.push(`${step.varName} = ${apply(step.varName)}`);
                else plan.warnings.push(`${step.varName}: unknown activation "${step.activation}"`);
            }
        }

        const output = this.outputVar(plan, steps) ?? inputArg;
        const indent = (lines, indent) => lines.map(line => " ".repeat(indent) + line);

        return [
            "import torch",
            "from torch import nn",
            "",
            "",
            `class ${graph.modelName}(nn.Module):`,
            "    def __init__(self):",
            "        super().__init__()",
            ...indent(initLines, 8),
            "",
            `    def forward(self, ${inputArg}):`,
            ...indent(forwardLines, 8),
            `        return ${output}`,
            "",
        ].join("\n");
    }
}