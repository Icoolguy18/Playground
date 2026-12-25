import {LAYER_CATALOG} from "../components/Constants.js";
import { TopologicalSort } from "./graphHelpers.js";
import { inputShape, sampleAxis, validShape } from "../graph/tensorLayout.js";
import { inputsOf } from "../graph/graphIR.js";
import { INPUT_COUNTS } from "../graph/operations.js";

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
    Add: shapes => mergeShapes("Add", shapes),
    Concat: (shapes, params, layout) => mergeShapes("Concat", shapes, params.dim ?? "feature", layout),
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

function imageTransform(transform) {
    return (shape, params, layout) => {
        if (shape.length !== 3) return result(null);
        const channel = sampleAxis("channel", shape.length, layout);
        return result(shape.map((n, i) => i === channel ? n : transform(n, params)));
    };
}

const sharedRules = {
    globalPool: imageTransform(() => 1),
    pad: imageTransform((n, p) => n + 2 * p.padding),
    resize: imageTransform((n, p) => n * p.scale_factor),
    preserve: SHAPE_RULES.ReLU,
    image: shape => result(shape.length === 3 ? [...shape] : null),
    pool: SHAPE_RULES.MaxPool2d,
    equal: SHAPE_RULES.Add
};
for (const [type, layer] of Object.entries(LAYER_CATALOG)) {
    if (layer.shapeRule) SHAPE_RULES[type] = sharedRules[layer.shapeRule];
}

// Residual addition requires equal shapes. Concatenation may vary only along
// the selected axis. Implicit broadcasting would differ between backends.
function mergeShapes(type, shapes, dim, layout) {
    if (shapes.length < INPUT_COUNTS[type].min || shapes.some(shape => !validShape(shape))) return result(null);
    const first = shapes[0];
    const axis = type === "Concat" ? sampleAxis(dim, first.length, layout) : -1;
    if (axis === null) return result(null);
    const compatible = shapes.every(shape => shape.length === first.length &&
        shape.every((size, i) => i === axis || size === first[i]));
    if (!compatible) return result(null);
    const output = [...first];
    if (axis !== -1) output[axis] = shapes.reduce((sum, shape) => sum + shape[axis], 0);
    return result(output);
}

export function inferShapes(nodes, edges, layout = "channels_first") {
    const results = new Map();
    for (const node of TopologicalSort(nodes, edges)) {
        const incoming = inputsOf({edges}, node.id);
        const inShapes = incoming.map(edge => results.get(edge.fromNodeId)?.outShape ?? null);
        const rule = SHAPE_RULES[node.type];
        if (INPUT_COUNTS[node.type]?.min === 2) {
            results.set(node.id, {inShape: null, inShapes, ...rule(inShapes, node.params, layout)});
            continue;
        }
        const inShape = node.type !== "Input" && inShapes.length === 1 ? inShapes[0] : null;
        const output = rule && (node.type === "Input" || inShape)
            ? rule(inShape, node.params, layout) : result(null);
        results.set(node.id, {inShape, ...output});
    }
    return results;
}
