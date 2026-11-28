import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../frontend/util/graphHelpers.js', import.meta.url), 'utf8');
const { TopologicalSort } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const nodes = (...ids) => ids.map(id => ({ id }));
const edge = (fromNodeId, toNodeId) => ({ fromNodeId, toNodeId });
const ids = result => result.map(node => node.id);

test('keeps every layer in a connected chain and orders dependencies first', () => {
    const graphNodes = nodes('output', 'hidden', 'input');
    const result = TopologicalSort(graphNodes, [edge('input', 'hidden'), edge('hidden', 'output')]);
    assert.deepEqual(ids(result), ['input', 'hidden', 'output']);
    assert.equal(result[0], graphNodes[2]);
});

test('waits for both branches before emitting their shared destination', () => {
    const result = ids(TopologicalSort(nodes('merge', 'left', 'right', 'input'), [
        edge('input', 'left'), edge('input', 'right'),
        edge('left', 'merge'), edge('right', 'merge'),
    ]));
    assert.equal(result.length, 4);
    for (const [from, to] of [['input', 'left'], ['input', 'right'], ['left', 'merge'], ['right', 'merge']]) {
        assert.ok(result.indexOf(from) < result.indexOf(to));
    }
});

test('preserves isolated layers and handles an empty graph', () => {
    assert.deepEqual(ids(TopologicalSort(nodes('a', 'b'), [])), ['a', 'b']);
    assert.deepEqual(TopologicalSort([], []), []);
});
