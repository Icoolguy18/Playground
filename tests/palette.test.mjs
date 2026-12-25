import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseHTML} from "linkedom";
import {initComponentBrowser} from "../frontend/components/ComponentBrowser.js";
import {initDragAndDrop} from "../frontend/components/LayerDragAndDrop.js";
import {LAYER_CATALOG} from "../frontend/components/Constants.js";

const html = readFileSync(new URL("../frontend/playground.html", import.meta.url), "utf8");
function setup() {
    const {document, window} = parseHTML(html);
    Object.assign(globalThis, {document, window});
    const added = [];
    initComponentBrowser(type => added.push(type));
    const search = document.getElementById("layerSearch");
    const filter = document.getElementById("layerSupport");
    return {
        added,
        card: type => document.querySelector('[data-type="' + type + '"]'),
        matches: () => [...document.querySelectorAll(".layer-card:not([hidden])")],
        search(query) {
            search.value = query;
            search.dispatchEvent(new window.Event("input"));
        },
        select(value) {
            for (const option of filter.options) option.selected = false;
            filter.querySelector('[value="' + value + '"]').selected = true;
            filter.dispatchEvent(new window.Event("change"));
        }
    };
}

test("the input group opens first and search restores manually opened groups", () => {
    const {card, search, matches} = setup();
    const input = card("Input").closest("details");
    const merge = card("Concat").closest("details");
    const feature = card("Linear").closest("details");
    assert.equal(document.querySelectorAll("details[open]").length, 1);
    assert.ok(input.hasAttribute("open"));
    input.removeAttribute("open");
    merge.setAttribute("open", "");
    search(" dense ");
    assert.ok(feature.hasAttribute("open"));
    assert.ok(merge.hidden);
    assert.deepEqual(matches().map(el => el.dataset.type), ["Linear"]);
    assert.equal(feature.querySelector(".category-count").textContent, "1");
    search("sigmoid");
    assert.ok(card("Sigmoid").closest("details").hasAttribute("open"));
    search("");
    assert.ok(!feature.hasAttribute("open"));
    assert.ok(!input.hasAttribute("open"));
    assert.ok(merge.hasAttribute("open"));
    assert.equal(matches().length, Object.keys(LAYER_CATALOG).length);
});

test("compatibility and text filters combine without changing the graph target", () => {
    const {select, search, matches, card} = setup();
    const selector = document.getElementById("frameworkSelector");
    const target = selector.value;
    const empty = document.getElementById("noSearchResults");
    for (const id of ["keras_3", "pytorch_2", "shared", "all"]) {
        select(id);
        const expected = Object.entries(LAYER_CATALOG).filter(([, {targets}]) =>
            !targets || id === "all" || (id === "shared" ? targets.keras_3 && targets.pytorch_2 : targets[id]));
        assert.equal(matches().length, expected.length);
    }
    search("GaussianNoise");
    select("pytorch_2");
    assert.equal(matches().length, 0);
    assert.equal(empty.hidden, false);
    select("keras_3");
    assert.ok(empty.hidden);
    assert.deepEqual(matches(), [card("GaussianNoise")]);
    assert.match(card("GaussianNoise").getAttribute("aria-label"), /Keras only/);
    assert.equal(selector.value, target);
});

test("filtered cards still add on click and provide their type on drag", () => {
    const {card, search, select, added} = setup();
    initDragAndDrop(() => {});
    select("shared");
    search("Tanh");
    const target = card("Tanh");
    target.click();
    assert.deepEqual(added, ["Tanh"]);
    const drag = new window.Event("dragstart");
    const data = {};
    drag.dataTransfer = {setData(key, value) {data[key] = value;}};
    target.dispatchEvent(drag);
    assert.equal(data.layerType, "Tanh");
});
