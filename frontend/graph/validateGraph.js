import { INPUT_COUNTS } from "./operations.js";

// A back edge identifies a cycle. A layer downstream of it is not itself cyclic.
function findCycles(outgoing, report) {
    const visited = new Set();
    const active = new Map();
    const path = [];
    function visit(id) {
        if (active.has(id)) {
            report(path.slice(active.get(id)));
            return;
        }
        if (visited.has(id)) return;
        visited.add(id);
        active.set(id, path.length);
        path.push(id);
        for (const next of outgoing.get(id)) visit(next);
        path.pop();
        active.delete(id);
    }
    for (const id of outgoing.keys()) visit(id);
}

// Validate an IR snapshot without modifying the editor or choosing a backend.
export function validateGraph({nodes, edges}) {
    const issues = [];
    function report(code, message, nodeIds = [], severity = "error") {
        issues.push({code, message, nodeIds, severity});
    }

    const byId = new Map();
    const names = new Set();
    const incoming = new Map();
    const outgoing = new Map();
    for (const node of nodes) {
        if (!node.id || byId.has(node.id)) {
            report("node-id", "Every layer needs a unique ID.", [node.id]);
            continue;
        }
        if (!node.name || names.has(node.name)) {
            report("node-name", "Every layer needs a unique name.", [node.id]);
        }
        names.add(node.name);
        byId.set(node.id, node);
        incoming.set(node.id, []);
        outgoing.set(node.id, []);
    }

    for (const edge of edges) {
        const {fromNodeId, toNodeId} = edge;
        if (!byId.has(fromNodeId) || !byId.has(toNodeId)) {
            report("endpoint", "A connection refers to a missing layer.", [fromNodeId, toNodeId]);
            continue;
        }
        incoming.get(toNodeId).push(edge);
        outgoing.get(fromNodeId).push(toNodeId);
    }

    for (const {id, name, type} of byId.values()) {
        if (!Object.hasOwn(INPUT_COUNTS, type)) {
            report("operation", `${name} uses an unknown operation (${type}).`, [id]);
            continue;
        }
        const {min, max} = INPUT_COUNTS[type];
        const wires = incoming.get(id);
        if (wires.length < min || (max !== null && wires.length > max)) {
            const expected = max === null ? `at least ${min}` : String(min);
            const sources = wires.map(edge => byId.get(edge.fromNodeId).name);
            const detail = sources.length ? ` from ${sources.join(", ")}` : "";
            report("input-count", `${name} expects ${expected} input${max === 1 ? "" : "s"} but receives ${wires.length}${detail}.`, [id]);
        }
        const slots = wires.map(edge => edge.inputIndex);
        if (new Set(slots).size !== slots.length ||
            slots.some(slot => !Number.isInteger(slot) || slot < 0 || slot >= slots.length)) {
            report("input-slot", `${name} needs unique, consecutive input slots starting at zero.`, [id]);
        }
    }

    const inputs = [...byId.values()].filter(node => node.type === "Input");
    if (!inputs.length) report("missing-input", "Add an Input layer to start the graph.");

    const labels = ids => ids.map(id => byId.get(id).name);
    findCycles(outgoing, ids => {
        const path = labels([...ids, ids[0]]).join(" → ");
        report("cycle", `Break the cycle ${path}.`, ids);
    });

    const reachable = new Set(inputs.map(node => node.id));
    for (const id of reachable) {
        for (const next of outgoing.get(id)) reachable.add(next);
    }
    const disconnected = [...byId.keys()].filter(id => !reachable.has(id));
    if (inputs.length && disconnected.length) {
        report("disconnected", `Unreachable from Input: ${labels(disconnected).join(", ")}.`, disconnected, "warning");
    }

    const outputs = [...reachable].filter(id => !outgoing.get(id).length && byId.get(id).type !== "Input");
    if (inputs.length && !outputs.length) {
        report("missing-output", "Connect an Input to a layer that produces an output.");
    }
    if (outputs.length > 1) {
        report("multiple-outputs", `Multiple graph outputs: ${labels(outputs).join(", ")}.`, outputs, "warning");
    }
    return issues;
}
