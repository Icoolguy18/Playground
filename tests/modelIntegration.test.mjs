import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelState } from '../frontend/components/ModelState.js';
import { DEFAULT_PARAMS } from '../frontend/components/Constants.js';
import { analyzeGraph, parameterBreakdown } from '../frontend/util/analyzeGraph.js';
import { PyTorchEmitter } from '../frontend/emmiters/PyTorchEmmiter.js';
import { KerasEmitter } from '../frontend/emmiters/KerasEmmiter.js';
import { nodeGroup } from '../frontend/components/NodeGroups.js';

function encoder() {
    const state = new ModelState();
    const definitions = [
        ['Input', { shape: '(3, 32, 32)' }],
        ['Conv2d', { in_channels: 3, out_channels: 16, kernel_size: 3, stride: 1, padding: 1 }],
        ['ReLU', {}], ['MaxPool2d', {}], ['BatchNorm2d', { num_features: 16 }],
        ['Dropout', {}], ['Flatten', {}], ['Linear', { in_features: 4096 }], ['Softmax', {}]
    ];
    definitions.forEach(([type, params], index) => state.addNode({ id: `n${index}`, type, params: { ...DEFAULT_PARAMS[type], ...params }, x: index * 250, y: 125 }));
    definitions.slice(1).forEach((_, index) => state.addEdge(`n${index}`, `n${index + 1}`));
    return state;
}

test('all current operators infer from the shared state and parameter edits propagate', () => {
    const state = encoder();
    let analysis = analyzeGraph(state.getGraph());
    assert.deepEqual(analysis.get('n6').output, [4096]);
    assert.deepEqual(analysis.get('n8').output, [10]);
    assert.equal(analysis.get('n1').params, 448);
    assert.equal(analysis.get('n4').params, 32);
    assert.equal(analysis.get('n7').params, 40970);
    state.updateParam('n1', 'in_channels', '4');
    analysis = analyzeGraph(state.getGraph());
    assert.equal(analysis.get('n1').output, null);
    assert.equal(analysis.get('n8').output, null);
    assert.throws(() => PyTorchEmitter.generate(state.getGraph()), /Check Conv2d/);
    state.removeEdge('n0', 'n1');
    assert.equal(state.edges.length, 7);
    state.removeNode('n4');
    assert(!state.edges.some(edge => edge.fromNodeId === 'n4' || edge.toNodeId === 'n4'));
    state.clear();
    assert.equal(state.nodes.size, 0); assert.equal(state.edges.length, 0);
});

test('invalid, duplicate, multi-input and cyclic connections leave the graph unchanged', () => {
    const state = new ModelState();
    ['a', 'b', 'c'].forEach(id => state.addNode({ id, type: 'ReLU', params: { inplace: false } }));
    assert.throws(() => state.addEdge('a', 'missing'), /exist/);
    assert.throws(() => state.addEdge('a', 'a'), /itself/);
    state.addEdge('a', 'b');
    assert.throws(() => state.addEdge('a', 'b'), /already/);
    assert.throws(() => state.addEdge('c', 'b'), /one input/);
    assert.throws(() => state.addEdge('b', 'a'), /cycle/);
    assert.equal(state.edges.length, 1);
});

test('both exporters generate supported APIs, with Python-safe literals and indentation', () => {
    const graph = encoder().getGraph();
    const pytorch = PyTorchEmitter.generate(graph);
    assert.match(pytorch, /^        self\.conv2d_1 = nn.Conv2d\(/m);
    assert.match(pytorch, /^        out_2 = self\.relu_2\(out_1\)$/m);
    assert.match(pytorch, /inplace=False/);
    assert.match(pytorch, /return out_8/);
    const keras = KerasEmitter.generate(graph);
    assert.match(keras, /keras.Input\(shape=\(3, 32, 32\)/);
    assert.match(keras, /layers.Conv2D\(filters=16/);
    assert.match(keras, /layers.ZeroPadding2D\(padding=1/);
    assert.match(keras, /layers.MaxPooling2D/);
    assert.match(keras, /layers.Dense\(units=10/);
    assert.match(keras, /layers.ReLU\(name="relu_2"\)/);
    assert.match(keras, /layers.Softmax\(axis=1/);
    assert.doesNotMatch(keras, /layers\.(conv2d|linear|maxpool2d)/);
});

test('export follows actual fan-out connections and returns every terminal', () => {
    const state = new ModelState();
    state.addNode({ id: 'source', type: 'Input', params: { shape: '(3, 8, 8)' } });
    state.addNode({ id: 'a', type: 'ReLU', params: { inplace: false } });
    state.addNode({ id: 'b', type: 'Dropout', params: { p: 0.5 } });
    state.addEdge('source', 'a'); state.addEdge('source', 'b');
    const pytorch = PyTorchEmitter.generate(state.getGraph());
    assert.match(pytorch, /self.relu_1\(x\)/); assert.match(pytorch, /self.dropout_2\(x\)/);
    assert.match(pytorch, /return \(out_1, out_2\)/);
    const keras = KerasEmitter.generate(state.getGraph());
    assert.match(keras, /name="relu_1"\)\(inputs\)/);
    assert.match(keras, /name="dropout_2"\)\(inputs\)/);
    assert.match(keras, /outputs=\[out_1, out_2\]/);
});

test('export blocks empty graphs, unconnected operators, invalid model names and unsupported flatten modes', () => {
    const state = new ModelState();
    assert.throws(() => PyTorchEmitter.generate(state.getGraph()), /Add an Input/);
    state.addNode({ id: 'input', type: 'Input', params: { shape: '(3, 8, 8)' } });
    state.addNode({ id: 'op', type: 'ReLU', params: { inplace: false } });
    assert.throws(() => PyTorchEmitter.generate(state.getGraph()), /Connect ReLU/);
    state.addEdge('input', 'op'); state.modelName = 'bad name';
    assert.throws(() => KerasEmitter.generate(state.getGraph()), /model name/);
    state.modelName = 'class'; assert.throws(() => PyTorchEmitter.generate(state.getGraph()), /keywords/);
    state.modelName = 'ValidName'; state.removeNode('op');
    state.addNode({ id: 'flat', type: 'Flatten', params: { start_dim: 2 } }); state.addEdge('input', 'flat');
    assert.throws(() => KerasEmitter.generate(state.getGraph()), /start_dim=1/);
});

test('semantic roles cover the live catalog, future training functions and custom role inheritance', () => {
    Object.keys(DEFAULT_PARAMS).forEach(type => assert.notEqual(nodeGroup(type), 'custom'));
    assert.equal(nodeGroup('ReLU'), 'activation'); assert.equal(nodeGroup('Flatten'), 'input');
    assert.equal(nodeGroup('AdamW'), 'optimizer'); assert.equal(nodeGroup('MSELoss'), 'loss');
    assert.equal(nodeGroup('MyLoss', 'loss'), 'loss'); assert.equal(nodeGroup('unknown'), 'custom');
});

test('parameter counts are independent of missing or mismatched tensor connections', () => {
    const state = new ModelState();
    for (const type of ['Linear', 'Conv2d', 'BatchNorm2d', 'ReLU', 'Dropout', 'Flatten', 'MaxPool2d', 'Softmax']) {
        state.addNode({ id: type, type, params: { ...DEFAULT_PARAMS[type] } });
    }
    let results = analyzeGraph(state.getGraph());
    assert.equal(results.get('Linear').params, 5130);
    assert.equal(results.get('Conv2d').params, 896);
    assert.equal(results.get('BatchNorm2d').params, 64);
    for (const type of ['ReLU', 'Dropout', 'Flatten', 'MaxPool2d', 'Softmax']) assert.equal(results.get(type).params, 0);
    assert.equal(results.get('Linear').output, null);
    assert.match(results.get('Linear').note, /Connect an upstream tensor/);
    state.addNode({ id: 'source', type: 'Input', params: { shape: '(128)' } });
    state.addEdge('source', 'Linear');
    results = analyzeGraph(state.getGraph());
    assert.equal(results.get('Linear').params, 5130);
    assert.equal(results.get('Linear').output, null);
    assert.match(results.get('Linear').note, /expects 512 input features.*provides 128/);
    state.updateParam('Linear', 'in_features', '128');
    results = analyzeGraph(state.getGraph());
    assert.equal(results.get('Linear').params, 1290);
    assert.deepEqual(results.get('Linear').output, [10]);
    state.updateParam('Linear', 'out_features', '');
    results = analyzeGraph(state.getGraph());
    assert.equal(results.get('Linear').params, null);
    assert.equal(results.get('Linear').output, null);
});


test('shape diagnostics distinguish mismatches, blocked descendants, and missing inputs without losing weight arithmetic', () => {
    const state = new ModelState();
    state.addNode({ id: 'input', type: 'Input', params: { shape: '(128)' } });
    state.addNode({ id: 'linear', type: 'Linear', params: { in_features: 512, out_features: 10 } });
    state.addNode({ id: 'relu', type: 'ReLU', params: { inplace: false } });
    state.addEdge('input', 'linear'); state.addEdge('linear', 'relu');
    let results = analyzeGraph(state.getGraph());
    assert.equal(results.get('linear').status, 'mismatch');
    assert.equal(results.get('linear').expected, '512 input features');
    assert.equal(results.get('linear').received, '128 input features');
    assert.equal(results.get('relu').status, 'blocked');
    assert.equal(results.get('relu').params, 0);
    const breakdown = parameterBreakdown(state.nodes.get('linear'));
    assert.equal(breakdown.weights, 5120); assert.equal(breakdown.biases, 10); assert.equal(breakdown.total, 5130);
    assert.equal(breakdown.formula, '512 × 10 + 10 = 5,130');
    state.updateParam('linear', 'in_features', 128);
    results = analyzeGraph(state.getGraph());
    assert.equal(results.get('linear').status, 'valid'); assert.equal(results.get('relu').status, 'valid');
    assert.equal(results.get('linear').expected, null);
    state.removeEdge('input', 'linear');
    assert.equal(analyzeGraph(state.getGraph()).get('linear').status, 'awaiting-input');
    state.updateParam('linear', 'out_features', 0); state.addEdge('input', 'linear');
    assert.equal(analyzeGraph(state.getGraph()).get('linear').status, 'invalid-config');
    assert.equal(parameterBreakdown(state.nodes.get('linear')).total, null);
});
