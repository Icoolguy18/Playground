// The canvas records connections in creation order. Explicit input slots take
// precedence when a graph already carries them, even if its edges are shuffled.
function orderedEdges(edges) {
    const slots = new Map();
    for (const {toNodeId, inputIndex} of edges) {
        if (!slots.has(toNodeId)) slots.set(toNodeId, {used: new Set(), next: 0});
        if (inputIndex !== undefined) slots.get(toNodeId).used.add(inputIndex);
    }

    return edges.map(({fromNodeId, toNodeId, inputIndex}) => {
        if (inputIndex === undefined) {
            const slot = slots.get(toNodeId);
            while (slot.used.has(slot.next)) slot.next++;
            inputIndex = slot.next++;
        }
        return {fromNodeId, toNodeId, inputIndex};
    });
}

// Preserve incomplete graphs for validation. Layout and backend settings stay
// with the caller, and editing a layer cannot mutate an earlier snapshot.
export function buildGraphIR({modelName, nodes, edges}) {
    return {
        modelName,
        nodes: nodes.map(({id, name, type, params}) => ({
            id, name, type, params: structuredClone(params ?? {})
        })),
        edges: orderedEdges(edges)
    };
}

export function inputsOf(graph, nodeId) {
    return graph.edges.filter(edge => edge.toNodeId === nodeId)
        .sort((a, b) => a.inputIndex - b.inputIndex);
}
