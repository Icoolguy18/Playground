import {Emitter} from "./Emitter.js";

export class KerasEmitter extends Emitter {
    render(plan, graph) {
        const steps = this.connectedSteps(plan);

        // Activation is already inline in the Keras kwargs, so step.activation is not used here.
        const lines = steps.map(step => {
            const call = `${step.className}(${this.formatKwargs(step.kwargs)})`;
            return step.type === "Input"
                ? `${step.varName} = ${call}`
                : `${step.varName} = ${call}(${step.inputVar})`;
        });

        const inputVar = steps.find(step => step.type === "Input")?.varName ?? "None";
        const output = this.outputVar(plan, steps) ?? "None";

        return [
            "import keras",
            "from keras import layers",
            "",
            ...lines,
            "",
            `model = keras.Model(inputs=${inputVar}, outputs=${output}, name="${graph.modelName}")`,
            "",
        ].join("\n");
    }
}