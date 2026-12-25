import {FRAMEWORK_REGISTRY, LAYER_CATALOG} from "../components/Constants.js";
import {ROLE, TYPE, PARAM_TYPES} from "../constants/LayerHelpers.js";
import {buildGraphIR, inputsOf} from "../graph/graphIR.js";
import {validateGraph} from "../graph/validateGraph.js";

export const MAX_BYTES = 5 * 1024 * 1024;
function check(ok, message) {
    if (!ok) throw new Error(message);
}

function decode(el, depth = 0) {
    check(depth < 24, "XML nesting exceeds 24 levels.");
    const kind = el.getAttribute("kind");
    const children = Array.from(el.children);
    if (kind === "array") {
        const tag = {layers: "layer", connections: "connection"}[el.tagName] ?? "item";
        return children.map(child => {
            check(child.tagName === tag, `Expected XML element <${tag}>.`);
            return decode(child, depth + 1);
        });
    }
    if (kind === null) {
        const fields = Object.create(null);
        for (const child of children) {
            check(!Object.hasOwn(fields, child.tagName), `Repeated field ${child.tagName}.`);
            fields[child.tagName] = decode(child, depth + 1);
        }
        return fields;
    }
    check(!children.length, "Unexpected nested XML value.");
    const text = el.textContent;
    if (kind === "string") return text;
    if (kind === "null" && !text.trim()) return null;
    if (kind === "boolean" && ["true", "false"].includes(text)) return text === "true";
    if (kind === "number" && text.trim() && Number.isFinite(Number(text))) return Number(text);
    throw new Error(`Invalid XML value for ${el.tagName}.`);
}

function parseXML(text) {
    check(!/<!\s*(DOCTYPE|ENTITY)/i.test(text), "XML DTDs and entities are unsupported.");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    check(doc.documentElement?.tagName === "modelGraph" && !doc.querySelector("parsererror"),
        "Expected well-formed modelGraph XML.");
    return decode(doc.documentElement);
}

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
const reserved = new Set(("False None True and as assert async await break class continue def del elif else except finally for from " +
    "global if import in is lambda nonlocal not or pass raise return try while with yield self nn torch keras layers super forward").split(" "));
const identifier = value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(value) && !reserved.has(value);

function readParams(type, values, path) {
    const specs = LAYER_CATALOG[type].params;
    check(record(values), `${path}.params must be an object.`);
    for (const key of Object.keys(values)) check(Object.hasOwn(specs, key), `${path} has unknown parameter ${key}.`);
    const params = {};
    for (const [key, spec] of Object.entries(specs)) {
        if (spec.role === ROLE.INFERRED) continue;
        const value = Object.hasOwn(values, key) ? values[key] :
            spec.role === ROLE.OPTIONAL ? spec.default : undefined;
        const error = `${path}.params.${key} is invalid or missing.`;
        if (value === null && spec.default === null) {
            params[key] = null;
            continue;
        }
        if (spec.type === TYPE.TUPLE) check(Array.isArray(value) && value.length && value.length <= 32 && value.every(positive), error);
        else if (spec.type === TYPE.INT) check(positive(value), error);
        else if (spec.type === TYPE.FLOAT) check(Number.isFinite(value) && value >= (spec.min ?? -Infinity)
            && value <= (spec.max ?? Infinity), error);
        else check(typeof value === "string" && (!spec.options || spec.options.includes(value)), error);
        params[key] = PARAM_TYPES[spec.type].parse(value, spec);
    }
    return params;
}

// Restore only editable fields. Never import expressions, links or inferred values.
export function readGraph(text) {
    check(text.length <= MAX_BYTES, "Graph exceeds 5 MiB.");
    const file = text.trimStart().startsWith("<") ? parseXML(text) : JSON.parse(text.trimStart());
    check(file?.schemaVersion === 1, "Expected graph schema version 1.");
    check(identifier(file.modelName), "Use a valid Python identifier for the model name.");
    check(["pytorch_2", "keras_3"].includes(file.framework), "Unknown target framework.");
    check(Array.isArray(file.layers) && file.layers.length <= 1000, "Expected up to 1000 layers.");
    check(Array.isArray(file.connections) && file.connections.length <= 5000, "Expected up to 5000 connections.");
    const ids = new Set(), names = new Set(), pairs = new Set();
    const nodes = file.layers.map((layer, i) => {
        const path = `layers[${i}]`;
        check(record(layer), `Invalid ${path}.`);
        const {id, name, type, x, y} = layer;
        check(typeof id === "string" && /^node_[0-9]{1,20}$/.test(id) && !ids.has(id), `${path} has an invalid or duplicate ID.`);
        check(identifier(name) && !names.has(name), `${path} has an invalid or duplicate name.`);
        check(typeof type === "string" && Object.hasOwn(LAYER_CATALOG, type), `${path} has an unsupported layer type.`);
        check([x, y].every(n => Number.isFinite(n) && Math.abs(n) <= 1e9), `${path} needs finite coordinates.`);
        ids.add(id);
        names.add(name);
        return {id, name, type, x, y, params: readParams(type, layer.params, path)};
    });
    const edges = file.connections.map((edge, i) => {
        const {fromNodeId: from, toNodeId: to, inputIndex} = edge ?? {};
        check(ids.has(from) && ids.has(to) && from !== to, `connections[${i}] has invalid endpoints.`);
        const key = from + ":" + to;
        check(!pairs.has(key), `connections[${i}] repeats an existing wire.`);
        pairs.add(key);
        return {fromNodeId: from, toNodeId: to, inputIndex};
    });
    const graph = buildGraphIR({modelName: file.modelName, nodes, edges});
    const slotIssue = validateGraph(graph).find(issue => issue.code === "input-slot");
    if (slotIssue) throw new Error(slotIssue.message);
    return {modelName: file.modelName, framework: FRAMEWORK_REGISTRY[file.framework], nodes,
        edges: nodes.flatMap(node => inputsOf(graph, node.id))};
}
