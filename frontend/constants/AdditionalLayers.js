import {ROLE, TYPE} from "./LayerHelpers.js";

const float = (value, min, max) => ({type: TYPE.FLOAT, role: ROLE.REQUIRED, default: value, min, max});
const integer = value => ({type: TYPE.INT, role: ROLE.REQUIRED, default: value});
const target = (className, params = {}, fixed = {}) => ({className, params, fixed});
const torch = (name, params) => target("nn." + name, params);
const keras = (name, params, fixed) => target("layers." + name, params, fixed);
const activation = name => keras("Activation", {}, {activation: name});

export const additionalLayers = {};

function register(type, code, description, targets, options = {}) {
    additionalLayers[type] = {
        group: "Activations", kind: "activation", badgeClass: "badge-activation",
        shapeRule: "preserve", params: {}, kerasPath: "activations",
        code, description, targets, ...options
    };
}

// Fixed activation names are application data. Imported graphs can only select a type.
for (const [type, code, fn, description] of [
    ["Sigmoid", "SIG", "sigmoid", "Map values to the interval between zero and one."],
    ["Tanh", "TH", "tanh", "Apply the hyperbolic tangent."],
    ["ReLU6", "R6", "relu6", "Clip a rectified linear output at six."],
    ["GELU", "GE", "gelu", "Apply the Gaussian error linear unit."],
    ["SELU", "SE", "selu", "Apply a scaled exponential linear unit."],
    ["CELU", "CE", "celu", "Apply a continuously differentiable ELU with unit alpha."],
    ["SiLU", "SI", "silu", "Apply Swish by multiplying the input by its sigmoid."],
    ["Mish", "MI", "mish", "Multiply each input by the hyperbolic tangent of its softplus."],
    ["Hardsigmoid", "HS", "hard_sigmoid", "Apply a piecewise linear sigmoid."],
    ["Hardswish", "HW", "hard_silu", "Multiply each input by the hard sigmoid."],
    ["Hardtanh", "HT", "hard_tanh", "Clamp each value between minus one and one."],
    ["Softsign", "SS", "softsign", "Divide by one plus the absolute input."],
    ["Softplus", "SP", "softplus", "Apply a smooth approximation of ReLU."],
    ["LogSigmoid", "LS", "log_sigmoid", "Calculate the logarithm of the sigmoid."],
    ["Tanhshrink", "TS", "tanh_shrink", "Subtract the hyperbolic tangent from the input."],
    ["Hardshrink", "HK", "hard_shrink", "Zero values within the default half-unit threshold."],
    ["Softshrink", "SK", "soft_shrink", "Shrink magnitudes towards zero by half a unit."],
    ["Identity", "ID", "linear", "Pass the tensor through unchanged."]
]) {
    register(type, code, description, {pytorch_2: torch(type), keras_3: activation(fn)});
}

register("LeakyReLU", "LR", "Scale the negative half of the input by an explicit slope.", {
    pytorch_2: torch("LeakyReLU", {negative_slope: "negative_slope"}),
    keras_3: keras("LeakyReLU", {negative_slope: "negative_slope"})
}, {params: {negative_slope: float(0.01, 0)}, kerasPath: "activation_layers/leaky_relu"});
register("ELU", "EL", "Apply an exponential linear unit with configurable alpha.", {
    pytorch_2: torch("ELU", {alpha: "alpha"}), keras_3: keras("ELU", {alpha: "alpha"})
}, {params: {alpha: float(1, 0)}, kerasPath: "activation_layers/elu"});
register("LogSoftmax", "LM", "Return log probabilities over the last dimension.", {
    pytorch_2: target("nn.LogSoftmax", {}, {dim: -1}), keras_3: activation("log_softmax")
});

for (const [type, code, fn] of [
    ["Exponential", "EX", "exponential"], ["SparsePlus", "S+", "sparse_plus"],
    ["SquarePlus", "SQ", "squareplus"], ["SparseSigmoid", "SG", "sparse_sigmoid"],
    ["Sparsemax", "SX", "sparsemax"]
]) register(type, code, "Apply the Keras " + fn + " activation.", {keras_3: activation(fn)});

register("RReLU", "RR", "Randomise the negative slope during training.", {pytorch_2: torch("RReLU")});
register("Threshold", "TR", "Replace values at or below the threshold.", {
    pytorch_2: torch("Threshold", {threshold: "threshold", value: "value"})
}, {params: {threshold: float(0), value: float(0)}});

const regularizer = {group: "Regularization & normalization", kind: "layer", badgeClass: "badge-linear"};
for (const [type, code, name, path] of [
    ["Dropout2d", "D2", "SpatialDropout2D", "spatial_dropout2d"],
    ["AlphaDropout", "AD", "AlphaDropout", "alpha_dropout"],
    ["GaussianDropout", "GD", "GaussianDropout", "gaussian_dropout"],
    ["FeatureAlphaDropout", "FA", null, null]
]) {
    register(type, code, "Regularise activations during training using " + (name ?? type) + ".", {
        pytorch_2: type === "GaussianDropout" ? null : torch(type, {p:"p"}),
        keras_3: name ? keras(name, {p:"rate"}) : null
    }, {...regularizer, params: {p:float(0.2, 0, 0.999999)}, kerasPath: "regularization_layers/" + path,
        shapeRule: ["Dropout2d","FeatureAlphaDropout"].includes(type) ? "image" : "preserve"});
}
register("GaussianNoise", "GN", "Add zero-mean Gaussian noise during training.", {
    keras_3: keras("GaussianNoise", {stddev:"stddev"})
}, {...regularizer, params: {stddev:float(0.1, 0, 1)}, kerasPath:"regularization_layers/gaussian_noise"});

register("ActivityRegularization", "AR", "Penalise the L1 and L2 norms of activations.", {
    keras_3: keras("ActivityRegularization", {l1:"l1", l2:"l2"})
}, {...regularizer, params:{l1:float(0, 0), l2:float(0, 0)}, kerasPath:"regularization_layers/activity_regularization"});
register("Rescaling", "RS", "Multiply each value by scale and add offset.", {
    keras_3: keras("Rescaling", {scale:"scale", offset:"offset"})
}, {group:"Input & reshaping", kind:"input", badgeClass:"badge-input",
    params:{scale:float(1 / 255), offset:float(0)}, kerasPath:"preprocessing_layers/image_preprocessing/rescaling"});

register("AvgPool2d", "AP", "Average each spatial window with valid padding.", {
    pytorch_2: torch("AvgPool2d", {kernel_size:"kernel_size", stride:"stride"}),
    keras_3: keras("AveragePooling2D", {kernel_size:"pool_size", stride:"strides"})
}, {group:"Feature layers", kind:"layer", badgeClass:"badge-conv", aliases:"AveragePooling2D",
    shapeRule:"pool", kerasPath:"pooling_layers/average_pooling2d",
    params:{kernel_size:integer(2), stride:{type:TYPE.INT, role:ROLE.OPTIONAL, default:null}}});

// Keep singleton spatial axes on both targets so either pool can precede Flatten.
const imageLayer = {group:"Feature layers", kind:"layer", badgeClass:"badge-conv"};
for (const [type, code, method, path] of [
    ["GlobalAvgPool2d", "GA", "Average", "average"],
    ["GlobalMaxPool2d", "GM", "Max", "max"]
]) {
    register(type, code, "Reduce each image channel to its " + path + ", retaining spatial axes.", {
        pytorch_2: target("nn.Adaptive" + (method === "Max" ? "Max" : "Avg") + "Pool2d", {}, {output_size:1}),
        keras_3: keras("Global" + method + "Pooling2D", {}, {keepdims:true})
    }, {...imageLayer, aliases:"Global" + method + "Pooling2D", shapeRule:"globalPool",
        kerasPath:"pooling_layers/global_" + path + "_pooling2d"});
}
register("ZeroPad2d", "ZP", "Add an equal zero border on all four sides.", {
    pytorch_2: torch("ZeroPad2d", {padding:"padding"}),
    keras_3: keras("ZeroPadding2D", {padding:"padding"})
}, {...imageLayer, shapeRule:"pad", params:{padding:integer(1)}, kerasPath:"reshaping_layers/zero_padding2d"});
register("Upsample", "UP", "Enlarge an image using nearest-neighbour interpolation.", {
    pytorch_2: torch("Upsample", {scale_factor:"scale_factor"}),
    keras_3: keras("UpSampling2D", {scale_factor:"size"})
}, {...imageLayer, shapeRule:"resize", params:{scale_factor:integer(2)}, kerasPath:"reshaping_layers/up_sampling2d"});

for (const [type, code, fn] of [
    ["Multiply", "MUL", "mul"], ["Maximum", "MAX", "maximum"], ["Minimum", "MIN", "minimum"],
    ["Subtract", "SUB", "sub"], ["Average", "AVG", null]
]) {
    register(type, code, type + " across equal-shaped inputs in wire order.", {
        pytorch_2: fn ? {className:"torch." + fn, invocation:"binaryReduction", params:{}} : null,
        keras_3: {className:"layers." + type, invocation:"listLayer", params:{}}
    }, {group:"Merge layers", kind:"merge", badgeClass:"badge-merge", shapeRule:"equal",
        maxInputs: type === "Subtract" ? 2 : null, kerasPath:"merging_layers/" + type.toLowerCase()});
}
