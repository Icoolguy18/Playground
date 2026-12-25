import test from "node:test";
import assert from "node:assert/strict";
import {DOMParser, parseHTML} from "linkedom";
import {catalogueCases, example} from "./test_constants/catalogue.mjs";
import {graphXML} from "../frontend/util/graphCards.js";
import {readGraph} from "../frontend/util/graphImport.js";
import {EMITTERS} from "../frontend/emitters/registry.js";
import {FRAMEWORK_REGISTRY} from "../frontend/components/Constants.js";

const {document} = parseHTML("<html></html>");
Object.assign(globalThis, {document, DOMParser, XMLSerializer:class {serializeToString(el) {return el.toString();}}});

for (const {type, id, cards, code, supported, issues} of catalogueCases()) {
    test(type + " on " + id + " preserves target support and order in JSON and XML", () => {
        const layer = cards.layers.at(-1);
        assert.equal(layer.parameters.trainable, 0);
        assert.ok(layer.outputShape);
        assert.equal(!!layer.documentation, supported);
        if (supported) {
            assert.ok(code);
            assert.doesNotMatch(code, /undefined|\bnull\b|=true\b/);
        } else {
            assert.equal(code, null);
            assert.equal(issues[0].code, "unsupported");
        }
        const json = readGraph(JSON.stringify(cards));
        const xml = readGraph(graphXML(cards));
        assert.deepEqual(xml, json);
        assert.equal(EMITTERS[id].preview(xml).code, code);
    });
}

test("Subtract preserves order and accepts exactly two inputs", () => {
    const source = example("Subtract", FRAMEWORK_REGISTRY.pytorch_2);
    assert.match(EMITTERS.pytorch_2.generate(source), /torch.sub\(input_0, relu_1\)/);
    source.edges.push({fromNodeId:"node_0",toNodeId:"node_2"});
    assert.equal(EMITTERS.pytorch_2.preview(source).code, null);
});
