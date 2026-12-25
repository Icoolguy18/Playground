// Canonical (torch-named) params -> per-framework class name and keyword names.
// Plain data only. Rules:
//   - A layer mapped to null has no equivalent in that framework (the emitter skips it).
//   - A param mapped to null is dropped for that framework.
//   - Keys must match the param names in LAYER_CATALOG.

import {AXIS, PARAM_TYPES, ROLE, TYPE} from "./LayerHelpers.js";
import {LAYER_CATALOG} from "../components/Constants.js";

export const FRAMEWORK_MAP = {
    pytorch_2: {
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

export const LAYOUT_AXES = {
    channels_first: { [AXIS.BATCH]: 0, [AXIS.CHANNEL]: 1, [AXIS.FEATURE]: 1, [AXIS.HEIGHT]: 2, [AXIS.WIDTH]: 3,},
    channels_last: { [AXIS.BATCH]: 0, [AXIS.HEIGHT]: 1, [AXIS.WIDTH]: 2, [AXIS.CHANNEL]: -1, [AXIS.FEATURE]: -1,},
};

export function translateLayer(layerType, params, framework, sampleRank = 1) {
    const layerMap = FRAMEWORK_MAP[framework.id][layerType];
    if (!layerMap) return null;

    const kwargs = [];
    for (const [name, spec] of Object.entries(LAYER_CATALOG[layerType].params)) {
        const value = params[name]
        const mappedName = layerMap.params[name]

        if (value == null) continue;
        if (mappedName === null) continue;
        if (mappedName === undefined) {
            throw new Error(`No ${framework.id} mapping for ${layerType}.${name}`);
        }

        if (spec.role === ROLE.OPTIONAL && value === spec.default) continue;

        if (name === "activation" && value === "none") continue;
        const text = spec.type === TYPE.AXIS ?
            String(value === AXIS.FEATURE && sampleRank > 1 ? -1 : LAYOUT_AXES[framework.layout][value]) :
            PARAM_TYPES[spec.type].format(value);

        kwargs.push([mappedName, text]);
    }

    return { className: layerMap.className, kwargs };
}
