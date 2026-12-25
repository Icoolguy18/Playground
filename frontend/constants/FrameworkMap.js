// Canonical (torch-named) params -> per-framework class name and keyword names.
// Plain data only. Rules:
//   - A layer mapped to null has no equivalent in that framework (the emitter skips it).
//   - A param mapped to null is dropped for that framework.
//   - Keys must match the param names in LAYER_CATALOG.

import {AXIS, PARAM_TYPES, ROLE, TYPE} from "./LayerHelpers.js";
import {LAYER_CATALOG} from "../components/Constants.js";
import {sampleAxis} from "../graph/tensorLayout.js";

export const FRAMEWORK_MAP = {
    pytorch_2: {
        Concat: {className: "torch.cat", invocation: "listFunction", params: {dim: "dim"}},
        Add: {className: "torch.add", invocation: "binaryReduction", params: {}},
        Input: null,  //todo: [CR] Seems redundant, if we add a checker in the frontend which checks for sanity that we are not introducing incorrect id, we can check for input type as well.
        Flatten: {
            className: "nn.Flatten",
            params: {}
        },
        Conv2d: {
            className: "nn.Conv2d",
            params: {
                in_channels: "in_channels",
                out_channels: "out_channels",
                kernel_size: "kernel_size",
                stride: "stride",
                activation: null
            }
        },
        MaxPool2d: {
            className: "nn.MaxPool2d",
            params: {
                kernel_size: "kernel_size",
                stride: "stride"
            }
        },
        Linear: {
            className: "nn.Linear",
            params: {
                in_features: "in_features",
                out_features: "out_features",
                activation: null
            }
        },
        Dropout: {
            className: "nn.Dropout",
            params: { p: "p" }
        },
        BatchNorm2d: {
            className: "nn.BatchNorm2d",
            params: { num_features: "num_features" }
        },
        ReLU: {
            className: "nn.ReLU",
            params: {}
        },
        Softmax: {
            className: "nn.Softmax",
            params: { dim: "dim" }
        }
    },

    keras_3: {
        Concat: {className: "layers.Concatenate", invocation: "listLayer", params: {dim: "axis"}},
        Add: {className: "layers.Add", invocation: "listLayer", params: {}},
        Input: {
            className: "keras.Input",
            params: { shape: "shape" }
        },
        Flatten: {
            className: "layers.Flatten",
            params: {}
        },
        Conv2d: {
            className: "layers.Conv2D",
            params: {
                in_channels: null,
                out_channels: "filters",
                kernel_size: "kernel_size",
                stride: "strides",
                activation: "activation"
            }
        },
        MaxPool2d: {
            className: "layers.MaxPooling2D",
            params: {
                kernel_size: "pool_size",
                stride: "strides"
            }
        },
        Linear: {
            className: "layers.Dense",
            params: {
                in_features: null, // Keras infers it
                out_features: "units",
                activation: "activation"
            }
        },
        Dropout: {
            className: "layers.Dropout",
            params: { p: "rate" }
        },
        BatchNorm2d: {
            className: "layers.BatchNormalization",
            params: { num_features: null }
        },
        ReLU: {
            className: "layers.ReLU",
            params: {}
        },
        Softmax: {
            className: "layers.Softmax",
            params: { dim: "axis" }
        }
    }
};

// Additional descriptors bind only local catalogue data to existing call styles.
for (const [type, definition] of Object.entries(LAYER_CATALOG)) {
    if (!definition.targets) continue;
    for (const id of Object.keys(FRAMEWORK_MAP)) {
        FRAMEWORK_MAP[id][type] = definition.targets[id] ?? null;
    }
}

// Runtime tensors include batch at index zero. Negative indexing keeps the
// last axis independent of rank for channels-last and feature projections.
export function runtimeAxis(dim, sampleRank, layout) {
    if (dim === AXIS.BATCH) return 0;
    const index = sampleAxis(dim, sampleRank, layout);
    if (index === null) throw new Error(`No ${dim} axis for sample rank ${sampleRank}`);
    if (index === sampleRank - 1 && (layout === "channels_last" || (dim === AXIS.FEATURE && sampleRank > 1))) {
        return -1;
    }
    return index + 1;
}

export function translateLayer(layerType, params, framework, sampleRank = 1) {
    const layerMap = FRAMEWORK_MAP[framework.id][layerType];
    if (!layerMap) return null;

    const kwargs = Object.entries(layerMap.fixed ?? {}).map(([key, value]) => [key,
        typeof value === "boolean" ? (value ? "True" : "False") : JSON.stringify(value)]);
    const definition = LAYER_CATALOG[layerType];
    for (const [name, spec] of Object.entries(definition.params)) {
        const value = params[name] ?? (spec.role === ROLE.REQUIRED ? spec.default : undefined);
        const mappedName = layerMap.params[name]

        if (value == null) continue;
        if (mappedName === null) continue;
        if (mappedName === undefined) {
            throw new Error(`No ${framework.id} mapping for ${layerType}.${name}`);
        }

        if (spec.role === ROLE.OPTIONAL && value === spec.default) continue;

        if (name === "activation" && value === "none") continue;
        const text = spec.type === TYPE.AXIS ?
            String(runtimeAxis(value, sampleRank, framework.layout)) :
            PARAM_TYPES[spec.type].format(value);

        kwargs.push([mappedName, text]);
    }

    const translated = {className: layerMap.className, kwargs};
    if (layerMap.invocation) translated.invocation = layerMap.invocation;
    return translated;
}
