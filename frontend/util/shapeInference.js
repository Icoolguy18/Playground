import { TopologicalSort } from "./graphHelpers.js";
import { inputShape, sampleAxis, validShape } from "../graph/tensorLayout.js";

function result(outShape, inferred = {}) {
    return validShape(outShape) ? {outShape, inferred} : {outShape: null, inferred: {}};
}

function spatial(shape, params, layout, pooling) {
    const {kernel_size: kernel, out_channels: channels} = params;
    const stride = params.stride ?? (pooling ? kernel : 1);
    if (shape.length !== 3 || !validShape([kernel, stride])) return result(null);
    const output = [...shape];
    for (const axis of ["height", "width"]) {
        const i = sampleAxis(axis, shape.length, layout);
        output[i] = Math.floor((shape[i] - kernel) / stride) + 1;
    }
    if (pooling) return result(output);
    const c = sampleAxis("channel", shape.length, layout);
    output[c] = channels;
    return result(output, {in_channels: shape[c]});
}

export const SHAPE_RULES = {
    Input: (_, params, layout) => result(inputShape(params.shape, layout)),
    Flatten: shape => result([shape.reduce((a, b) => a * b, 1)]),
    ReLU: shape => result([...shape]),
    Dropout: shape => result([...shape]),
    Softmax: (shape, params, layout) => {
        const dim = params.dim ?? "feature";
        if (dim !== "batch" && sampleAxis(dim, shape.length, layout) === null) return result(null);
        return result([...shape]);
    },
    Conv2d: (shape, params, layout) => spatial(shape, params, layout, false),
    MaxPool2d: (shape, params, layout) => spatial(shape, params, layout, true),
    Linear: (shape, params) => result([...shape.slice(0, -1), params.out_features], {
        in_features: shape.at(-1)
    }),
    BatchNorm2d: (shape, _, layout) => {
        const c = sampleAxis("channel", shape.length, layout);
        return c === null ? result(null) : result([...shape], {num_features: shape[c]});
    }
};

export function inferShapes(nodes, edges, layout = "channels_first") {
    const results = new Map();
    for (const node of TopologicalSort(nodes, edges)) {
        const incoming = edges.filter(edge => edge.toNodeId === node.id);
        const inShape = node.type !== "Input" && incoming.length === 1
            ? results.get(incoming[0].fromNodeId)?.outShape ?? null : null;
        const rule = SHAPE_RULES[node.type];
        const output = rule && (node.type === "Input" || inShape)
            ? rule(inShape, node.params, layout) : result(null);
        results.set(node.id, {inShape, ...output});
    }
    return results;
}
