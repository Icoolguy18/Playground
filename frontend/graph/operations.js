// Input counts describe the operation, independent of how a backend calls it.
const unary = Object.freeze({min: 1, max: 1});
const merge = Object.freeze({min: 2, max: null});

export const INPUT_COUNTS = Object.freeze({
    Input: Object.freeze({min: 0, max: 0}),
    Flatten: unary,
    Conv2d: unary,
    MaxPool2d: unary,
    Linear: unary,
    Dropout: unary,
    BatchNorm2d: unary,
    ReLU: unary,
    Softmax: unary,
    Concat: merge,
    Add: merge
});
