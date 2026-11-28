import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

// A tiny page with just what ConnectionManager needs: the SVG wire layer and the node viewport.
const { window, document } = parseHTML(`
<html><body>
  <section id="canvasContainer">
    <svg id="svgConnectionsLayer"></svg>
    <div id="graphViewport"></div>
  </section>
</body></html>`);
globalThis.window = window;
globalThis.document = document;
globalThis.CustomEvent = window.CustomEvent;
window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 10, height: 10 });

const { modelState } = await import('../frontend/components/ModelState.js');
const { connectionManager } = await import('../frontend/components/nodes/ConnectionManager.js');

const edgeList = () => modelState.edges.map(e => `${e.fromNodeId}->${e.toNodeId}`).sort();

function resetState() {
    connectionManager.clearAll();
    modelState.nodes.clear();
    modelState.edges = [];
    document.getElementById('graphViewport').replaceChildren();
}

function makeNode(id) {
    const node = document.createElement('div');
    node.className = 'graph-node';
    node.id = id;
    node.innerHTML = '<div class="socket socket-input"></div><input class="node-param-input"><div class="socket socket-output"></div>';
    document.getElementById('graphViewport').appendChild(node);
    modelState.addNode({ id, type: 'Linear', params: {} });
    return node;
}

function connect(from, to) {
    connectionManager.startConnection(from.querySelector('.socket-output'));
    connectionManager.completeConnection(to.querySelector('.socket-input'));
}

function wireBetween(from, to) {
    return connectionManager.connections.find(c => c.fromNode === from && c.toNode === to);
}

function pressKey(target, key) {
    const event = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'key', { value: key });
    target.dispatchEvent(event);
}

test('removeEdge removes only the edge whose both ends match', () => {
    resetState();
    modelState.addEdge('A', 'B');
    modelState.addEdge('A', 'C'); // same source
    modelState.addEdge('D', 'B'); // same target

    modelState.removeEdge('A', 'B');

    assert.deepEqual(edgeList(), ['A->C', 'D->B']);
});

test('removeEdge on a missing edge changes nothing', () => {
    resetState();
    modelState.addEdge('A', 'B');
    modelState.removeEdge('B', 'A');
    assert.deepEqual(edgeList(), ['A->B']);
});

test('removeNode drops the node and every edge touching it', () => {
    resetState();
    ['A', 'B', 'C'].forEach(id => modelState.addNode({ id, type: 'Linear', params: {} }));
    modelState.addEdge('A', 'B');
    modelState.addEdge('B', 'C');
    modelState.addEdge('A', 'C');

    modelState.removeNode('B');

    assert.equal(modelState.nodes.has('B'), false);
    assert.deepEqual(edgeList(), ['A->C']);
});

test('clicking a wire and pressing Delete removes that wire and only its edge', () => {
    resetState();
    const a = makeNode('A'), b = makeNode('B'), c = makeNode('C');
    connect(a, b);
    connect(a, c);
    assert.deepEqual(edgeList(), ['A->B', 'A->C']);
    assert.equal(document.querySelectorAll('#svgConnectionsLayer .connection').length, 2);

    let refreshes = 0;
    const onUpdate = () => refreshes++;
    window.addEventListener('modelGraphUpdated', onUpdate);

    const wire = wireBetween(a, b);
    wire.hitEl.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(connectionManager.selectedConnection, wire);
    assert.ok(wire.groupEl.classList.contains('selected'));

    pressKey(document.body, 'Delete');
    window.removeEventListener('modelGraphUpdated', onUpdate);

    assert.deepEqual(edgeList(), ['A->C']);
    assert.equal(connectionManager.connections.length, 1);
    assert.equal(document.querySelectorAll('#svgConnectionsLayer .connection').length, 1);
    assert.equal(connectionManager.selectedConnection, null);
    assert.equal(refreshes, 1, 'code view is told to refresh');
});

test('Backspace while typing in a param box does not delete the selected wire', () => {
    resetState();
    const a = makeNode('A'), b = makeNode('B');
    connect(a, b);
    connectionManager.selectConnection(wireBetween(a, b));

    pressKey(a.querySelector('.node-param-input'), 'Backspace');

    assert.deepEqual(edgeList(), ['A->B']);
});

test('clicking empty canvas clears the selection, so Delete does nothing', () => {
    resetState();
    const a = makeNode('A'), b = makeNode('B');
    connect(a, b);
    connectionManager.selectConnection(wireBetween(a, b));

    document.getElementById('canvasContainer').dispatchEvent(new window.Event('mousedown', { bubbles: true }));
    pressKey(document.body, 'Delete');

    assert.equal(connectionManager.selectedConnection, null);
    assert.deepEqual(edgeList(), ['A->B']);
});

test('deleting a node removes its wires from the canvas and its edges from the model', () => {
    resetState();
    const a = makeNode('A'), b = makeNode('B'), c = makeNode('C');
    connect(a, b);
    connect(b, c);
    connectionManager.selectConnection(wireBetween(a, b));

    // Same two calls the node's ✕ button makes in NodeManager.
    connectionManager.removeNodeConnections(b);
    modelState.removeNode('B');

    assert.deepEqual(edgeList(), []);
    assert.equal(document.querySelectorAll('#svgConnectionsLayer .connection').length, 0);
    assert.equal(connectionManager.selectedConnection, null);
});
