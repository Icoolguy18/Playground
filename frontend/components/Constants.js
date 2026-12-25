import {additionalLayers} from "../constants/AdditionalLayers.js";
import { ROLE, TYPE, AXIS } from '../constants/LayerHelpers.js';
export const FRAMEWORK_REGISTRY = {
    pytorch_2: {
        id: "pytorch_2",
        name: "PyTorch",
        version: "2.x",
        syntaxStyle: "nn.Module",
        fileExtension: "py",
        layout: "channels_first"
    },
    keras_3: {
        id: "keras_3",
        name: "Keras / TensorFlow",
        version: "3.x",
        syntaxStyle: "Functional",
        fileExtension: "py",
        layout: "channels_last"
    },
    onnx: {
        id: "onnx",
        name: "ONNX",
        version: "1.0",
        syntaxStyle: "Graph Spec",
        fileExtension: "onnx"
    }
}

// Canonical layer catalog (v0.10).
// - Param keys use PyTorch names; torch is the source of truth. Input is Keras-native (torch has no Input layer).
// - Tensor layout is channels-first everywhere: Input.shape is (C, H, W) or (features,).
// - Entries are plain data (JSON-compatible). Behaviour lives in LayerHelpers.js (PARAM_TYPES) and in code below.
// - role: REQUIRED = must have a value (default only prefills the box)
//         OPTIONAL = may be omitted from generated code when it equals `default` (default must match the framework's own)
//         INFERRED = no input box; filled by shape inference from the previous layer
const ACTIVATION_OPTIONS = ["none", "relu", "sigmoid", "tanh", "softmax"];

const MERGE_LAYERS = {
    Concat: {
        code: "CAT", group: "Merge layers", kind: "merge", badgeClass: "badge-merge",
        description: "Join two or more tensors in wire order along the selected dimension.",
        params: {
            dim: {type: TYPE.AXIS, role: ROLE.REQUIRED, default: AXIS.FEATURE,
                options: [AXIS.FEATURE, AXIS.CHANNEL, AXIS.HEIGHT, AXIS.WIDTH],
                description: "Feature selects the last dimension. Channel follows the image layout."}
        }
    },
    Add: {
        code: "ADD", group: "Merge layers", kind: "merge", badgeClass: "badge-merge",
        description: "Sum two or more tensors element by element. All shapes must match.",
        params: {}
    }
};

export const LAYER_CATALOG = {
    Input: {
        code: "IN",
        group: "Input & reshaping",
        kind: "input",
        badgeClass: "badge-input",
        description: "Define the channel-first tensor entering the model.",
        params: {
            shape: { type: TYPE.TUPLE, role: ROLE.REQUIRED, default: [3, 224, 224] }
        }
    },

    Flatten: {
        code: "FL",
        group: "Input & reshaping",
        kind: "input",
        badgeClass: "badge-input",
        description: "Combine tensor dimensions into a feature vector.",
        params: {}
    },

    Conv2d: {
        code: "C2",
        group: "Feature layers",
        kind: "layer",
        badgeClass: "badge-conv",
        description: "Extract spatial features with a two-dimensional convolution.",
        params: {
            in_channels: { type: TYPE.INT, role: ROLE.INFERRED, description: "Number of channels in the input image" },
            out_channels: { type: TYPE.INT, role: ROLE.REQUIRED, default: 32, description: "Number of channels produced by the convolution" },
            kernel_size: { type: TYPE.INT, role: ROLE.REQUIRED, default: 3, description: "Size of the convolving kernel" },
            stride: { type: TYPE.INT, role: ROLE.OPTIONAL, default: null, description: "Stride of the convolution. Default: 1" },
            activation: { type: TYPE.ENUM, role: ROLE.OPTIONAL, default: "none", options: ACTIVATION_OPTIONS }
        }
    },

    MaxPool2d: {
        code: "MP",
        group: "Feature layers",
        kind: "layer",
        badgeClass: "badge-conv",
        description: "Downsample spatial dimensions using max pooling.",
        params: {
            kernel_size: { type: TYPE.INT, role: ROLE.REQUIRED, default: 2, description: "the size of the window to take a max over" },
            stride: { type: TYPE.INT, role: ROLE.OPTIONAL, default: null, description: " the stride of the window. Default value is kernel_size" }
        }
    },

    Linear: {
        code: "FC", aliases: "Dense",
        group: "Feature layers",
        kind: "layer",
        badgeClass: "badge-linear",
        description: "Project the last feature dimension into output units.",
        params: {
            in_features: { type: TYPE.INT, role: ROLE.INFERRED, description: "size of each input sample" },
            out_features: { type: TYPE.INT, role: ROLE.REQUIRED, default: 10, description: "size of each output sample" },
            activation: { type: TYPE.ENUM, role: ROLE.OPTIONAL, default: "none", options: ACTIVATION_OPTIONS }
        }
    },

    Dropout: {
        code: "DO",
        group: "Regularization & normalization",
        kind: "layer",
        badgeClass: "badge-linear",
        description: "Randomly zero activations during training.",
        params: {
            p: { type: TYPE.FLOAT, role: ROLE.REQUIRED, min: 0, max: 1, default: 0.2,
                description: "exclusion probability (contrary to srivastava et. al., 2014 where q = inclusion probability)" },
        }
    },

    BatchNorm2d: {
        code: "BN",
        group: "Regularization & normalization",
        kind: "layer",
        badgeClass: "badge-norm",
        description: "Normalize feature channels using batch statistics.",
        params: {
            num_features: { type: TYPE.INT, role: ROLE.INFERRED, description: "C from an expected input of size (N,C,H,W)" }
        }
    },

    ReLU: {
        code: "RL",
        group: "Activations",
        kind: "activation",
        badgeClass: "badge-activation",
        description: "Apply a rectified linear activation.",
        params: {}
    },

    ...MERGE_LAYERS,
    ...additionalLayers,
    Softmax: {
        code: "SM",
        group: "Activations",
        kind: "activation",
        badgeClass: "badge-activation",
        description: "Normalize scores along the selected tensor dimension.",
        params: {
            // Required: torch's default dim is deprecated. Step 2 maps it to Keras `axis`.
            dim: { type: TYPE.AXIS, role: ROLE.REQUIRED, default: AXIS.FEATURE, description: "A dimension along which Softmax will be computed (so every slice along dim will sum to 1)." },
        }
    }
};


export const BADGE_MAP = Object.fromEntries(
    Object.entries(LAYER_CATALOG).map(([type, definition]) => [
        type,
        definition.badgeClass
    ])
);

// Starting values for a new node: every non-inferred param that has a default.
// NodeManager still uses this until step 3 makes the inputs follow the schema.
export const DEFAULT_PARAMS = Object.fromEntries(
    Object.entries(LAYER_CATALOG).map(([type, definition]) => [
        type,
        Object.fromEntries(
            Object.entries(definition.params)
                .filter(([, spec]) => spec.role !== ROLE.INFERRED && spec.default !== undefined)
                .map(([name, spec]) => [name, structuredClone(spec.default)])
        )
    ])
);
