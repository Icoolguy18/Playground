import {TopologicalSort} from "./graphHelpers.js";

export const SHAPE_RULES = {
    Input: (inShape, params)  => ({
        outShape: [...params.shape],
        inferred: {}
    }),
    Flatten: (inShape) => ({
        outShape: [inShape.reduce((a, b) => a * b, 1)],
        inferred: {}
    }),
    ReLU: (inShape) => ({
        outShape: [...inShape],
        inferred: {}
    }),
    Conv2d: (inShape, params) => {
        if (inShape.length !== 3) return { outShape: null, inferred: {}};
        const [C, H, W] = inShape;
        const stride = params.stride ?? 1;
        const outH = Math.floor((H - params.kernel_size) / stride) + 1;
        const outW = Math.floor((W - params.kernel_size) / stride) + 1;

        if (outH < 1 || outW < 1) return { outShape: null, inferred: {} };
        return {
            outShape: [params.out_channels, outH, outW],
            inferred: { in_channels : C }
    }},
    MaxPool2d: (inShape, params) => {
        if (inShape.length !== 3) return { outShape: null, inferred: {}};
        const [C, H, W] = inShape;
        const stride = params.stride ?? params.kernel_size;
        const outH = Math.floor((H - params.kernel_size) / stride) + 1;
        const outW = Math.floor((W - params.kernel_size) / stride) + 1;
        if (outH < 1 || outW < 1) return { outShape: null, inferred: {} };
        return {
            outShape: [C, outH, outW],
            inferred: {}
        }
    },
    Linear: (inShape, params) => {
        const in_features = inShape[inShape.length - 1];

        return {
            outShape: [...inShape.slice(0, - 1), params.out_features],
            inferred: { in_features }
        }
    },
    BatchNorm2d: (inShape) => {
        if (inShape.length !== 3) return { outShape: null, inferred: {} };
        const [C] = inShape;
        return {
            outShape: [...inShape],
            inferred: { num_features: C}
        }
    },
    Dropout: (inShape) => ({
        outShape: [...inShape],
        inferred: {}
    }),
    Softmax: (inShape) => ({
        outShape: [...inShape],
        inferred: {}
    })
}

export function inferShapes(nodes, edges) {
    const results = new Map();
    const sortedNodes = TopologicalSort(nodes, edges);

    for (const node of sortedNodes) {
        // todo: Recommended to keep it single node input output format for
        //  easier graphing and inferred properties
        const inEdges = edges.filter(e => e.toNodeId === node.id);

        // Topological order guarantees the source is already in `results`.
        let inShape = null;
        if (node.type !== "Input" && inEdges.length === 1) {
            inShape = results.get(inEdges[0].fromNodeId)?.outShape ?? null;
        }

        // Input always runs its rule; every other layer needs a known input shape.
        const canRun = node.type === "Input" || inShape !== null;
        const { outShape, inferred } = canRun
            ? SHAPE_RULES[node.type](inShape, node.params)
            : { outShape: null, inferred: {} };

        results.set(node.id, { inShape, outShape, inferred });
    }

    return results;
}