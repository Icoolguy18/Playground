import {DEFAULT_PARAMS, FRAMEWORK_REGISTRY, LAYER_CATALOG} from "../../frontend/components/Constants.js";
import {EMITTERS} from "../../frontend/emitters/registry.js";
import {graphCards} from "../../frontend/util/graphCards.js";

export function example(type, framework) {
    const merge = LAYER_CATALOG[type].kind === "merge";
    const types = merge ? ["Input", "ReLU", type] : ["Input", type];
    const nodes = types.map((op, i) => ({
        id: "node_" + i, name: op.toLowerCase() + "_" + i, type: op, x: 10, y: i * 20,
        params: op === "Input" ? {shape:[3,6,8]} : structuredClone(DEFAULT_PARAMS[op])
    }));
    const edges = (merge ? [[0,1],[0,2],[1,2]] : [[0,1]]).map(([a,b]) => ({
        fromNodeId: nodes[a].id, toNodeId: nodes[b].id
    }));
    return {modelName:"CatalogExample", nodes, edges, framework};
}

export function* catalogueCases() {
    for (const [type, layer] of Object.entries(LAYER_CATALOG)) {
        if (!layer.targets) continue;
        for (const [id, emitter] of Object.entries(EMITTERS)) {
            const source = example(type, FRAMEWORK_REGISTRY[id]);
            const cards = graphCards(source);
            const {code, issues} = emitter.preview(source);
            yield {type, id, source, cards, code, issues, supported: !!layer.targets[id]};
        }
    }
}
