import { AXIS } from "../constants/LayerHelpers.js";

// Shape arrays omit the batch dimension. Only image inputs use the canvas CHW convention.
export function inputShape(shape, layout) {
    if (!validShape(shape)) return null;
    if (shape.length !== 3 || layout !== "channels_last") return [...shape];
    return [shape[1], shape[2], shape[0]];
}

export function validShape(shape) {
    return Array.isArray(shape) && shape.length > 0 &&
        shape.every(size => Number.isSafeInteger(size) && size > 0);
}

// Resolve semantic axes within a single sample. Batch cannot be concatenated
// when the graph has no explicit batch dimension.
export function sampleAxis(dim, rank, layout) {
    if (dim === AXIS.FEATURE) return rank - 1;
    if (rank !== 3) return null;
    const axes = layout === "channels_last"
        ? [AXIS.HEIGHT, AXIS.WIDTH, AXIS.CHANNEL]
        : [AXIS.CHANNEL, AXIS.HEIGHT, AXIS.WIDTH];
    const index = axes.indexOf(dim);
    return index < 0 ? null : index;
}
