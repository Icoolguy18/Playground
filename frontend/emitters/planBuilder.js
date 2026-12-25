import {inferShapes} from "../util/shapeInference.js";
import {translateLayer} from "../constants/FrameworkMap.js";
import {inputsOf} from "../graph/graphIR.js";

// Builds a framework-specific, ready-to-format plan from the graph.
// Steps come in topological order (inferShapes returns its Map in that order).
// Each step: { id, type, varName, inputVar, className, kwargs, activation }
export function buildPlan(graph, framework) {

    const shapes = inferShapes(graph.nodes, graph.edges, framework.layout);
    const nodesById = new Map(graph.nodes.map(n => [n.id, n]));
    const varNames = new Map();
    const steps = [];
    const issues = [];

    for (const [id, shape] of shapes) {
        const node = nodesById.get(id);
        const merged = {...node.params, ...shape.inferred};

        // Record the name first, so later nodes can use it as their input even
        // when this node emits nothing (e.g. Input in PyTorch).
        const varName = node.name;
        varNames.set(node.id, varName);

        const inEdges = inputsOf(graph, node.id);
        const inputVar = inEdges.length === 1 ? varNames.get(inEdges[0].fromNodeId) : null;

        if (shape.outShape === null) {
            // Report the failing layer once, rather than every downstream dependency.
            if (node.type === "Input" || shape.inShape) {
                issues.push({code: "unresolved-shape", severity: "error", nodeIds: [id],
                    message: `${varName} (${node.type}) cannot infer an output for [${shape.inShape ?? node.params.shape}]. Check the dimensions and parameters.`});
            }
            continue;
        }

        if (node.type === "Input") merged.shape = shape.outShape;

        const layer = translateLayer(node.type, merged, framework, shape.inShape?.length);
        if (!layer) continue; // no equivalent layer in this framework

        const activation = (node.params.activation && node.params.activation !== "none")
            ? node.params.activation : null;

        steps.push({id, type: node.type, varName, inputVar, className: layer.className, kwargs: layer.kwargs, activation});
    }

    return {steps, issues, warnings: []};
}
