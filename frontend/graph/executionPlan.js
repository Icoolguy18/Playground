import { inputsOf } from "./graphIR.js";
import { inferShapes } from "../util/shapeInference.js";

// Input slots determine argument order. The topological order determines when
// each result becomes available, even if a branch feeds multiple consumers.
export function executionPlan(graph, layout) {
    const shapes = inferShapes(graph.nodes, graph.edges, layout);
    const nodes = new Map(graph.nodes.map(node => [node.id, node]));
    const consumed = new Set(graph.edges.map(edge => edge.fromNodeId));
    const steps = [];
    const issues = [];

    for (const [id, shape] of shapes) {
        const {name, type, params} = nodes.get(id);
        const sources = inputsOf(graph, id).map(edge => edge.fromNodeId);
        const inputShapes = sources.map(source => shapes.get(source)?.outShape);
        if (!shape.outShape) {
            if (inputShapes.every(Boolean)) {
                const sizes = inputShapes.map(s => "[" + s.join(", ") + "]").join(" and ");
                const reason = type !== "Concat" && sources.length > 1 ? `${type} needs equal shapes`
                    : type === "Concat" ? `Concat needs matching dimensions outside the ${params.dim ?? "feature"} axis`
                    : "Check the input dimensions and parameters";
                issues.push({code: "unresolved-shape", severity: "error", nodeIds: [id],
                    message: `${name} (${type}): ${reason}. Received ${sizes || JSON.stringify(params.shape ?? [])}.`});
            }
            continue;
        }

        const resolved = {...params, ...shape.inferred};
        if (type === "Input") resolved.shape = shape.outShape;
        steps.push({
            id, type, varName: name, params: resolved,
            inputVars: sources.map(source => nodes.get(source).name),
            inputShapes, outputShape: shape.outShape
        });
    }
    return {
        steps, issues,
        inputs: steps.filter(step => step.type === "Input").map(step => step.varName),
        outputs: steps.filter(step => !consumed.has(step.id)).map(step => step.varName)
    };
}
