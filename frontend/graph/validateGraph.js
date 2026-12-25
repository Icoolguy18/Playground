import { INPUT_COUNTS } from "./operations.js";

// Validate an IR snapshot without modifying the editor or choosing a backend.
export function validateGraph({nodes, edges}) {
    const issues = [];
    function report(code, message, nodeIds = [], severity = "error") {
        issues.push({code, message, nodeIds, severity});
    }

    const byId = new Map();
    const names = new Set();
    const incoming = new Map();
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
    }

    for (const edge of edges) {
        const {fromNodeId, toNodeId} = edge;
        if (!byId.has(fromNodeId) || !byId.has(toNodeId)) {
            report("endpoint", "A connection refers to a missing layer.", [fromNodeId, toNodeId]);
            continue;
        }
        incoming.get(toNodeId).push(edge);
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

    return issues;
}
