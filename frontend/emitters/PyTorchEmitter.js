import { Emitter } from "./Emitter.js";

const TORCH_ACTIVATIONS = {
    relu: v => `torch.relu(${v})`,
    sigmoid: v => `torch.sigmoid(${v})`,
    tanh: v => `torch.tanh(${v})`,
    softmax: v => `torch.softmax(${v}, dim=-1)`,
}

export class PyTorchEmitter extends Emitter {
    mergeCalls = {
        listFunction: step => `${step.className}([${step.inputVars.join(", ")}], ${this.formatKwargs(step.kwargs)})`,
        binaryReduction: step => step.inputVars.reduce((a, b) => `${step.className}(${a}, ${b})`)
    };

    render(plan, graph) {
        const {steps, inputs: [inputArg], outputs: [output]} = plan;
        const initLines = [];
        const forwardLines = [];
        for (const step of steps) {
            if (step.invocation) {
                forwardLines.push(`${step.varName} = ${this.mergeCalls[step.invocation](step)}`);
                continue;
            }
            initLines.push(`self.${step.varName} = ${step.className}(${this.formatKwargs(step.kwargs)})`);
            forwardLines.push(`${step.varName} = self.${step.varName}(${step.inputVars[0]})`);
            if (step.activation) {
                const apply = TORCH_ACTIVATIONS[step.activation];
                if (apply) forwardLines.push(`${step.varName} = ${apply(step.varName)}`);
                else plan.warnings.push(`${step.varName}: unknown activation "${step.activation}"`);
            }
        }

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
