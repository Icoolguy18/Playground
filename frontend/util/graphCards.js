import { LAYER_CATALOG } from "../components/Constants.js";
import { FRAMEWORK_MAP } from "../constants/FrameworkMap.js";
import { inferShapes } from "./shapeInference.js";
import { buildGraphIR } from "../graph/graphIR.js";

const kerasPaths = {
    Add: "merging_layers/add",
    Concat: "merging_layers/concatenate",
    Input: "core_layers/input",
    Flatten: "reshaping_layers/flatten",
    Linear: "core_layers/dense",
    Conv2d: "convolution_layers/convolution2d",
    MaxPool2d: "pooling_layers/max_pooling2d",
    BatchNorm2d: "normalization_layers/batch_normalization",
    Dropout: "regularization_layers/dropout",
    ReLU: "activation_layers/relu",
    Softmax: "activation_layers/softmax"
};

function documentation(type, keras) {
    if (keras) return FRAMEWORK_MAP.keras_3[type] ? `https://keras.io/api/layers/${LAYER_CATALOG[type].kerasPath ?? kerasPaths[type]}/` : null;
    const mapped = FRAMEWORK_MAP.pytorch_2[type];
    if (!mapped && type !== "Input") return null;
    const path = !mapped ? "tensors" : "generated/" + mapped.className.replace(/^nn\./, "torch.nn.");
    return `https://docs.pytorch.org/docs/stable/${path}.html`;
}

function tensorflowDocumentation(type) {
    const name = FRAMEWORK_MAP.keras_3[type]?.className;
    if (!name) return null;
    const path = name.replace(/^keras\./, "").replaceAll(".", "/");
    return `https://www.tensorflow.org/api_docs/python/tf/keras/${path}`;
}

// Count distinct trainable scalars once, including bias or affine offset.
function parameterCounts(type, params, shape) {
    const { outShape, inferred } = shape ?? {};
    let trainable = 0;
    let positions = 1;
    switch (type) {
        case "Conv2d":
            trainable = outShape ? (inferred.in_channels * params.kernel_size ** 2 + 1) * params.out_channels : null;
            positions = outShape && outShape.reduce((a, b) => a * b, 1) / params.out_channels;
            break;
        case "BatchNorm2d":
            trainable = outShape ? 2 * inferred.num_features : null;
            positions = outShape && outShape.reduce((a, b) => a * b, 1) / inferred.num_features;
            break;
        case "Linear":
            trainable = outShape ? (inferred.in_features + 1) * params.out_features : null;
            positions = outShape && outShape.slice(0, -1).reduce((a, b) => a * b, 1);
            break;
    }
    if (!Number.isSafeInteger(trainable)) trainable = null;
    return {
        trainable,
        reusedAcrossPositions: trainable === null ? null : positions > 1 ? trainable : 0,
        sharedAcrossLayers: 0
    };
}

export function graphCards(source) {
    const {modelName, nodes, edges} = buildGraphIR(source);
    const {framework} = source;
    const keras = framework.id === "keras_3";
    const shapes = inferShapes(nodes, edges, framework.layout);
    const layers = nodes.map((node, index) => {
        const shape = shapes.get(node.id);
        const {x, y} = source.nodes[index];
        return {
            ...node,
            x, y,
            description: LAYER_CATALOG[node.type].description,
            documentation: documentation(node.type, keras),
            tensorflowDocumentation: tensorflowDocumentation(node.type),
            inputShape: shape?.inShape ?? null,
            ...(shape?.inShapes && {inputShapes: shape.inShapes}),
            outputShape: shape?.outShape ?? null,
            inferred: shape?.inferred ?? {},
            parameters: parameterCounts(node.type, node.params, shape)
        };
    });
    const byId = new Map(layers.map(layer => [layer.id, layer]));
    const connections = edges.map(({fromNodeId, toNodeId, inputIndex}) => ({
        fromNodeId, toNodeId, inputIndex,
        from: byId.get(fromNodeId).name,
        to: byId.get(toNodeId).name,
        shape: byId.get(fromNodeId).outputShape,
        description: "Passes the source output tensor to the destination input. The connection has no weights of its own.",
        documentation: keras ? "https://keras.io/guides/functional_api/" : "https://docs.pytorch.org/docs/stable/notes/modules.html",
        tensorflowDocumentation: "https://www.tensorflow.org/guide/keras/functional_api"
    }));
    return {schemaVersion: 1, modelName, framework: framework.id, layout: framework.layout, layers, connections};
}

// Field names come from the catalog. User values are always text nodes.
export function graphXML(graph) {
    function encode(key, value) {
        const element = document.createElementNS(null, key);
        if (Array.isArray(value)) {
            const tag = {layers: "layer", connections: "connection"}[key] ?? "item";
            element.setAttribute("kind", "array");
            for (const item of value) element.appendChild(encode(tag, item));
        } else if (value !== null && typeof value === "object") {
            for (const [field, item] of Object.entries(value)) element.appendChild(encode(field, item));
        } else {
            element.setAttribute("kind", value === null ? "null" : typeof value);
            if (value !== null) element.textContent = String(value);
        }
        return element;
    }
    return new XMLSerializer().serializeToString(encode("modelGraph", graph));
}
