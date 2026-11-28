import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';

test('live page integrates the original graph components, inspector and code drawer', async t => {
    const html = await readFile(new URL('../frontend/playground.html', import.meta.url), 'utf8');
    const { window, document } = parseHTML(html);
    globalThis.window = window; globalThis.document = document; globalThis.CustomEvent = window.CustomEvent;
    // linkedom omits the native HTMLSelectElement.value setter.
    Object.defineProperty(window.HTMLSelectElement.prototype, 'value', {
        get() { return [...this.options].find(option => option.hasAttribute('selected'))?.value ?? this.options[0]?.value ?? ''; },
        set(value) { [...this.options].forEach(option => option.toggleAttribute('selected', option.value === String(value))); },
        configurable: true
    });
    let active = document.body;
    Object.defineProperty(document, 'activeElement', { get: () => active, configurable: true });
    window.HTMLElement.prototype.focus = function () { active = this; };
    window.HTMLElement.prototype.scrollIntoView = function () {};
    window.HTMLElement.prototype.scrollTo = function ({ top = 0, left = 0 }) { this.scrollTop = top; this.scrollLeft = left; };
    window.HTMLElement.prototype.setPointerCapture = function () {};
    Object.defineProperties(window.HTMLElement.prototype, { clientWidth: { get: () => 900 }, clientHeight: { get: () => 420 } });
    // Synthetic geometry exercises scaled coordinate math without claiming browser layout verification.
    window.Element.prototype.getBoundingClientRect = function () {
        const scale = Number(document.getElementById('graphViewport')?.dataset.scale) || 1;
        const node = this.closest?.('.graph-node');
        let left = 50, top = 200, width = 1600, height = 400;
        if (node) {
            left += parseFloat(node.style.left) * scale; top += parseFloat(node.style.top) * scale;
            width = 194; height = 106;
            if (this.matches('.socket')) { left += (this.matches('.socket-output') ? 188 : -8) * scale; top += 45 * scale; width = 14; height = 14; }
        }
        return { left, top, width: width * scale, height: height * scale, right: left + width * scale, bottom: top + height * scale };
    };
    document.elementFromPoint = () => null;
    let copied = '';
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async text => { copied = text; } } }, configurable: true });
    await import('../frontend/main.js');
    const { modelState } = await import('../frontend/components/ModelState.js');
    const { connectionManager } = await import('../frontend/components/nodes/ConnectionManager.js');
    const { codeDrawer } = await import('../frontend/components/CodeDrawer.js');
    const { selectNode } = await import('../frontend/components/nodes/NodeManager.js');
    const $ = id => document.getElementById(id);
    const event = (target, type) => target.dispatchEvent(new window.Event(type, { bubbles: true }));

    await t.test('empty state and unavailable export are clear', () => {
        assert.equal(modelState.nodes.size, 0);
        assert.equal($('canvasEmpty').hidden, false);
        assert.equal(document.querySelectorAll('.layer-card').length, 9);
        assert.equal(document.querySelectorAll('.legend-item').length, 6);
        $('btnToggleCode').click();
        assert.equal($('copyBtn').disabled, true); assert.equal($('exportBtn').disabled, true);
        assert.match($('codeMessage').textContent, /Add an Input/);
        assert.equal(document.querySelector('.playground-container').inert, true);
        $('btnCloseDrawer').click();
        assert.equal(document.activeElement, $('btnToggleCode'));
    });
    await t.test('the example uses the real state, wires, metrics and emitters', () => {
        $('btnLoadExample').click();
        assert.equal(modelState.nodes.size, 6); assert.equal(modelState.edges.length, 5);
        assert.equal(connectionManager.connections.length, 5);
        assert.equal(document.querySelectorAll('.connection-path:not(.temp-wire)').length, 5);
        assert.equal($('canvasEmpty').hidden, true);
        assert.equal($('metricShape').textContent, '10');
        assert.equal($('metricParams').textContent, '41,418');
        assert.equal($('node_1').dataset.nodeKind, 'input');
        assert.equal($('node_2').dataset.nodeKind, 'layer');
        assert.equal($('node_3').dataset.nodeKind, 'activation');
        $('btnToggleCode').click();
        assert.equal($('exportBtn').disabled, false);
        assert.match(document.querySelector('#codeOutput code').textContent, /nn.Linear\(in_features=4096, out_features=10\)/);
        $('btnCloseDrawer').click();
    });
    await t.test('parameter edits update state, tensor contracts and open code without losing focus', () => {
        selectNode('node_6');
        const field = document.querySelector('#operatorParameters [name="out_features"]');
        field.focus(); field.value = '12'; event(field, 'input');
        assert.equal(modelState.nodes.get('node_6').params.out_features, '12');
        assert.equal($('metricShape').textContent, '12'); assert.equal(document.activeElement, field);
        assert.equal($('node_6').querySelector('.node-shape').textContent, '12');
        $('btnToggleCode').click();
        assert.match(document.querySelector('#codeOutput code').textContent, /out_features=12/);
        $('btnCloseDrawer').click();
        selectNode('node_2');
        const channels = document.querySelector('#operatorParameters [name="in_channels"]');
        channels.value = '4'; event(channels, 'input');
        assert.match($('metricValidation').textContent, /unresolved/);
        assert.equal($('node_2').dataset.shapeStatus, 'mismatch');
        assert.equal($('node_3').dataset.shapeStatus, 'blocked');
        assert.match($('node_2').querySelector('.node-status').textContent, /Shape mismatch/);
        assert.equal($('shapeDiagnostic').hidden, false);
        assert.match($('shapeComparison').textContent, /4 input channels/);
        assert.match($('shapeComparison').textContent, /3 input channels/);
        assert.equal($('parameterFormula').textContent, '16 × 4 × 3 × 3 + 16 = 592');
        assert.doesNotMatch($('metricParams').textContent, /\?/);
        $('btnToggleCode').click(); assert.equal($('exportBtn').disabled, true); $('btnCloseDrawer').click();
        channels.value = '3'; event(channels, 'input'); assert.equal($('metricValidation').textContent, 'Derived');
        assert.equal($('node_2').dataset.shapeStatus, 'valid');
        assert.equal($('node_2').querySelector('.node-status').hidden, true);
        assert.equal($('shapeDiagnostic').hidden, true);
    });
    await t.test('routing, scaled coordinates, arrangement and zoom operate on existing connections', () => {
        $('connectionRouting').value = 'elbow'; event($('connectionRouting'), 'change');
        assert.match(connectionManager.connections[0].pathEl.getAttribute('d'), / H .* V /);
        $('btnZoomIn').click();
        const sourcePoint = connectionManager.getSocketCenter($('node_1').querySelector('.socket-output'));
        assert.equal(Math.round(sourcePoint.x), modelState.nodes.get('node_1').x + 195);
        modelState.updatePosition('node_3', 700, 250); $('btnAutoLayout').click();
        assert.equal(modelState.nodes.get('node_3').y, 125);
        assert.equal($('node_3').style.top, '125px');
    });
    await t.test('tabs, search and the inspector collapse preserve access to working controls', () => {
        $('libraryTab-training').click(); assert.equal($('library-training').hidden, false); assert.equal($('library-layers').hidden, true);
        $('libraryTab-layers').click();
        $('layerSearch').value = 'relu'; event($('layerSearch'), 'input');
        assert.equal([...document.querySelectorAll('.layer-card')].filter(card => !card.hidden).length, 1);
        $('layerSearch').value = 'nothing-matches'; event($('layerSearch'), 'input'); assert.equal($('noSearchResults').hidden, false);
        $('layerSearch').value = ''; event($('layerSearch'), 'input');
        $('inspectorTab-details').click(); assert.equal($('inspector-details').hidden, false);
        $('toggleInspector').click(); assert.equal($('operatorInspector').hidden, true);
        selectNode('node_3'); assert.equal($('operatorInspector').hidden, true);
        $('btnCanvasInspector').click(); assert.equal($('operatorInspector').hidden, false);
        assert.match($('inspectorKind').textContent, /Activation/);
        $('btnTogglePalette').click(); assert($('workspace').classList.contains('palette-hidden'));
        $('btnTogglePalette').click();
    });
    await t.test('independent panel controls and canvas focus preserve graph, zoom and intentional visibility', () => {
        const positions = [...modelState.nodes.values()].map(node => [node.id, node.x, node.y]);
        const paths = connectionManager.connections.map(connection => connection.pathEl.getAttribute('d'));
        const zoom = $('zoomLevel').textContent;
        $('btnClosePalette').focus(); $('btnClosePalette').click();
        assert.equal($('layerPalette').hidden, true);
        assert.equal($('btnCanvasPalette').getAttribute('aria-expanded'), 'false');
        assert.equal($('operatorInspector').hidden, false);
        assert.equal(document.activeElement, $('btnCanvasPalette'));
        $('btnCanvasFocus').click();
        assert.equal($('workspace').classList.contains('canvas-focus'), true);
        assert.equal($('layerPalette').hidden, true); assert.equal($('operatorInspector').hidden, true);
        assert.equal($('btnCanvasFocus').getAttribute('aria-pressed'), 'true');
        selectNode('node_1'); assert.equal($('operatorInspector').hidden, true);
        $('btnCanvasFocus').click();
        assert.equal($('layerPalette').hidden, true); assert.equal($('operatorInspector').hidden, false);
        assert.equal($('btnCanvasFocus').getAttribute('aria-pressed'), 'false');
        $('btnCanvasPalette').click(); assert.equal($('layerPalette').hidden, false);
        $('btnCanvasInspector').click(); assert.equal($('operatorInspector').hidden, true);
        assert.equal($('workspace').classList.contains('inspector-hidden'), true);
        $('btnCanvasFocus').click();
        $('btnCanvasInspector').click();
        assert.equal($('workspace').classList.contains('canvas-focus'), false);
        assert.equal($('operatorInspector').hidden, false); assert.equal($('layerPalette').hidden, true);
        $('btnCanvasPalette').click();
        assert.deepEqual([...modelState.nodes.values()].map(node => [node.id, node.x, node.y]), positions);
        assert.deepEqual(connectionManager.connections.map(connection => connection.pathEl.getAttribute('d')), paths);
        assert.equal($('zoomLevel').textContent, zoom);
        // On a phone, either panel can be opened without stacking over the other.
        window.matchMedia = () => ({ matches: true });
        $('btnCanvasInspector').click(); $('btnCanvasInspector').click();
        assert.equal($('operatorInspector').hidden, false); assert.equal($('layerPalette').hidden, true);
        $('btnCanvasPalette').click();
        assert.equal($('layerPalette').hidden, false); assert.equal($('operatorInspector').hidden, true);
        delete window.matchMedia;
        $('btnCanvasInspector').click();
    });
    await t.test('model naming changes the exported definition', () => {
        $('modelNameInput').value = 'ResearchEncoder'; event($('modelNameInput'), 'input');
        assert.equal(modelState.modelName, 'ResearchEncoder');
        $('btnToggleCode').click();
        assert.match(document.querySelector('#codeOutput code').textContent, /class ResearchEncoder/);
        $('btnCloseDrawer').click();
    });
    await t.test('framework switching, copy and edge deletion update generated code and state', async () => {
        $('frameworkSelector').value = 'keras_3'; event($('frameworkSelector'), 'change');
        $('btnToggleCode').click();
        assert.match(document.querySelector('#codeOutput code').textContent, /layers.Conv2D/);
        await codeDrawer.copy(); assert.match(copied, /keras.Model/);
        const edge = connectionManager.connections[0]; event(edge.pathEl, 'click');
        assert.equal(modelState.edges.length, 4); assert.equal(connectionManager.connections.length, 4);
        assert.equal($('exportBtn').disabled, true);
        $('btnCloseDrawer').click();
    });
    await t.test('node deletion, click insertion, and clear leave no stale state or wires', () => {
        selectNode('node_2'); $('btnRemoveSelected').click();
        assert.equal(modelState.nodes.has('node_2'), false); assert.equal($('node_2'), null);
        assert.equal(modelState.edges.length, 3); assert.equal(connectionManager.connections.length, 3);
        document.querySelector('.layer-card[data-type="Softmax"]').click();
        assert.equal(modelState.nodes.size, 6);
        $('btnClear').click(); assert.equal(modelState.nodes.size, 0); assert.equal(modelState.edges.length, 0);
        assert.equal(connectionManager.connections.length, 0); assert.equal(document.querySelectorAll('.connection-path').length, 0);
        assert.equal($('canvasEmpty').hidden, false); assert.equal($('inspectorSelection').textContent, 'No selection');
        assert.equal($('metricParams').textContent, '—');
    });
    await t.test('keyboard connections, pointer movement and scaled drop insertion use the live graph', () => {
        ['Input', 'Conv2d', 'ReLU'].forEach(type => document.querySelector('.layer-card[data-type="' + type + '"]').click());
        const send = (target, type, fields) => {
            const next = new window.Event(type, { bubbles: true }); Object.assign(next, fields); target.dispatchEvent(next);
        };
        const output = $('node_1').querySelector('.socket-output');
        const input = $('node_2').querySelector('.socket-input');
        send(output, 'keydown', { key: 'Enter' }); assert.equal(connectionManager.isConnecting, true);
        send(input, 'keydown', { key: 'Enter' }); assert.equal(modelState.edges.length, 1);
        const handle = $('node_2').querySelector('.node-header');
        const before = modelState.nodes.get('node_2').x;
        const scale = Number($('graphViewport').dataset.scale);
        send(handle, 'pointerdown', { button: 0, pointerId: 1, clientX: 200, clientY: 200 });
        send(handle, 'pointermove', { pointerId: 1, clientX: 200 + 50 * scale, clientY: 200 });
        send(handle, 'pointerup', { pointerId: 1, clientX: 200 + 50 * scale, clientY: 200 });
        assert.equal(Math.round(modelState.nodes.get('node_2').x - before), 50);
        const newX = 600, newY = 280;
        send($('canvasContainer'), 'drop', { clientX: 50 + (newX + 96) * scale, clientY: 200 + (newY + 35) * scale, dataTransfer: { getData: () => 'Linear' } });
        const added = [...modelState.nodes.values()].at(-1);
        assert.equal(added.type, 'Linear'); assert.equal(Math.round(added.x), newX); assert.equal(Math.round(added.y), newY);
        $('btnClear').click();
    });

    await t.test('Linear distinguishes numeric output units, known weights and unresolved shape', () => {
        document.querySelector('.layer-card[data-type="Linear"]').click();
        assert.equal($('metricParams').textContent, '5,130');
        assert.equal($('node_1').dataset.shapeStatus, 'awaiting-input');
        assert.equal($('parameterFormula').textContent, '512 × 10 + 10 = 5,130');
        assert.match($('metricValidation').textContent, /unresolved/);
        assert.equal($('node_1').querySelector('.node-units').textContent, '10');
        assert.equal($('node_1').querySelector('.node-shape').textContent, 'Unresolved');
        const features = document.querySelector('#operatorParameters [name="in_features"]');
        const units = document.querySelector('#operatorParameters [name="out_features"]');
        assert.equal(features.type, 'number'); assert.equal(units.type, 'number');
        features.value = '128'; event(features, 'input');
        units.value = '64'; event(units, 'input');
        assert.equal($('node_1').querySelector('.node-units').textContent, '64');
        assert.equal($('metricParams').textContent, '8,256');
        document.querySelector('.layer-card[data-type="ReLU"]').click();
        assert.equal($('metricParams').textContent, '8,256');
        selectNode('node_1');
        const invalidUnits = document.querySelector('#operatorParameters [name="out_features"]');
        invalidUnits.value = ''; event(invalidUnits, 'input');
        assert.equal($('metricParams').textContent, '0 + ?');
        $('btnClear').click();
    });

});
