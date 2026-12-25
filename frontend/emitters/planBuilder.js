import {inferShapes} from "../util/shapeInference.js";
import {translateLayer} from "../constants/FrameworkMap.js";
import {inputsOf} from "../graph/graphIR.js";

// Builds a framework-specific, ready-to-format plan from the graph.
// Steps come in topological order (inferShapes returns its Map in that order).
// Each step: { id, type, varName, inputVar, className, kwargs, activation }
export function buildPlan(graph, framework) {

    const shapes = inferShapes(graph.nodes, graph.edges);
    const nodesById = new Map(graph.nodes.map(n => [n.id, n]));
    const varNames = new Map();
    const steps = [];
    const warnings = [];

    if (!graph.nodes.some(n => n.type === "Input")) {
        warnings.push("Model has no Input layer");
    }

    for (const [id, shape] of shapes) {
        const node = nodesById.get(id);
        const merged = {...node.params, ...shape.inferred};

        // Record the name first, so later nodes can use it as their input even
        // when this node emits nothing (e.g. Input in PyTorch).
        const varName = node.name;
        varNames.set(node.id, varName);

        const inEdges = inputsOf(graph, node.id);
        const inputVar = inEdges.length === 1 ? varNames.get(inEdges[0].fromNodeId) : null;

        if (inEdges.length > 1) {
            warnings.push(`${varName} has more than one input`);
        }
        if (node.type !== "Input" && shape.outShape === null) {
            warnings.push(`${varName}: shape could not be inferred`);
        }

        // The stored shape is channels-first (C, H, W); channels-last frameworks want (H, W, C).
        if (node.type === "Input" && framework.layout === "channels_last" && Array.isArray(merged.shape)) {
            merged.shape = [...merged.shape.slice(1), merged.shape[0]];
        }

        const layer = translateLayer(node.type, merged, framework);
        if (!layer) continue; // no equivalent layer in this framework

        const activation = (node.params.activation && node.params.activation !== "none")
            ? node.params.activation : null;

        steps.push({id, type: node.type, varName, inputVar, className: layer.className, kwargs: layer.kwargs, activation});
    }

    return {steps, warnings};
}
