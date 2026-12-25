import {Emitter} from "./Emitter.js";

export class KerasEmitter extends Emitter {
    mergeCalls = {
        listLayer: step => `[${step.inputVars.join(", ")}]`
    };

    render(plan, graph) {
        const {steps, inputs: [inputVar], outputs: [output]} = plan;

        // Activation is already inline in the Keras kwargs, so step.activation is not used here.
        const lines = steps.map(step => {
            const call = `${step.className}(${this.formatKwargs(step.kwargs)})`;
            if (step.type === "Input") return `${step.varName} = ${call}`;
            const args = step.invocation ? this.mergeCalls[step.invocation](step) : step.inputVars[0];
            return `${step.varName} = ${call}(${args})`;
        });

        return [
            "import keras",
            "from keras import layers",
            "",
            ...lines,
            "",
            `model = keras.Model(inputs=${inputVar}, outputs=${output}, name=${JSON.stringify(graph.modelName)})`,
            "",
        ].join("\n");
    }
}
