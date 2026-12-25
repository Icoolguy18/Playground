// Golden-file tests: each sample model is emitted for every framework and compared
// with the expected file in tests/test_constants/<model>.<framework>.py.
// When an output change is intended, regenerate the goldens with:
//   UPDATE_GOLDEN=1 npm test        (PowerShell: $env:UPDATE_GOLDEN=1; npm test)
// then review the diff in git before committing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { EMITTERS } from '../frontend/emitters/registry.js';
import { Emitter } from '../frontend/emitters/Emitter.js';
import { mergeGraph } from './test_constants/mergeGraphs.mjs';
import { FRAMEWORK_REGISTRY } from '../frontend/components/Constants.js';
import { AXIS } from '../frontend/constants/LayerHelpers.js';

const GOLDEN_DIR = new URL('./test_constants/', import.meta.url);
const UPDATE = process.env.UPDATE_GOLDEN === '1';

const node = (id, type, name, params = {}) => ({ id, type, name, params });
const chain = (...ids) => ids.slice(1).map((toNodeId, i) => ({ fromNodeId: ids[i], toNodeId }));

test('Keras constructs list layers and preserves the same slot order', () => {
    const code = EMITTERS.keras_3.generate(mergeGraph());
    assert.ok(code.includes('residual = layers.Add()([positive, x, masked])'));
    assert.ok(code.includes('joined = layers.Concatenate(axis=-1)([residual, x])'));
    assert.ok(code.includes('inputs=x, outputs=joined'));
    assert.match(EMITTERS.keras_3.generate(mergeGraph([3,5,7], 'width')), /axis=2/);
});

test('PyTorch emits ordered function calls inside forward only', () => {
    const code = EMITTERS.pytorch_2.generate(mergeGraph());
    assert.ok(code.includes('residual = torch.add(torch.add(positive, x), masked)'));
    assert.ok(code.includes('joined = torch.cat([residual, x], dim=1)'));
    assert.ok(code.includes('return joined'));
    assert.doesNotMatch(code.split('def forward')[0], /torch\.(cat|add)/);
    assert.match(EMITTERS.pytorch_2.generate(mergeGraph([3,5,7], 'width')), /dim=3/);
});

test('the inferred layout feeds input construction and downstream layer parameters', () => {
    const graph = {
        modelName: 'Projection',
        nodes: [node('x','Input','image',{shape:[3,12,20]}),
            node('y','Linear','projection',{out_features:10}),
            node('s','Softmax','probabilities',{dim:'feature'})],
        edges: chain('x','y','s')
    };
    assert.match(EMITTERS.keras_3.generate(graph), /shape=\(12, 20, 3\)/);
    const torch = EMITTERS.pytorch_2.generate(graph);
    assert.match(torch, /in_features=20/);
    assert.match(torch, /Softmax\(dim=-1\)/);
    graph.nodes[0].params.shape = [7,20];
    assert.match(EMITTERS.keras_3.generate(graph), /shape=\(7, 20\)/);
});

test('shape errors identify the failing layer and block downstream code', () => {
    const graph = {
        modelName: 'Invalid',
        nodes: [node('x','Input','input',{shape:[3,4,4]}),
            node('p','MaxPool2d','pool',{kernel_size:5}), node('f','Flatten','flat')],
        edges: chain('x','p','f')
    };
    for (const emitter of Object.values(EMITTERS)) {
        const result = emitter.preview(graph);
        assert.equal(result.code, null);
        assert.deepEqual(result.issues.map(issue => issue.nodeIds), [['p']]);
    }
});

const MODELS = {
    // Conv stack: exercises in_channels/in_features inference, stride defaults,
    // a torch functional activation and the Keras channels-last shape flip.
    small_cnn: {
        modelName: 'SmallCNN',
        nodes: [
            node('in', 'Input', 'input_1', { shape: [3, 32, 32] }),
            node('conv', 'Conv2d', 'conv2d_1', { out_channels: 16, kernel_size: 3, activation: 'relu' }),
            node('bn', 'BatchNorm2d', 'batchnorm2d_1'),
            node('pool', 'MaxPool2d', 'maxpool2d_1', { kernel_size: 2 }),
            node('flat', 'Flatten', 'flatten_1'),
            node('fc', 'Linear', 'linear_1', { out_features: 10 }),
        ],
        edges: chain('in', 'conv', 'bn', 'pool', 'flat', 'fc'),
    },
    // Dense stack: exercises Dropout p -> rate and Softmax dim/axis resolution.
    mlp: {
        modelName: 'MLP',
        nodes: [
            node('in', 'Input', 'input_1', { shape: [784] }),
            node('fc1', 'Linear', 'linear_1', { out_features: 128, activation: 'relu' }),
            node('drop', 'Dropout', 'dropout_1', { p: 0.2 }),
            node('fc2', 'Linear', 'linear_2', { out_features: 10 }),
            node('sm', 'Softmax', 'softmax_1', { dim: AXIS.FEATURE }),
        ],
        edges: chain('in', 'fc1', 'drop', 'fc2', 'sm'),
    },
};

test('renderers receive canonical inputs without editor or framework metadata', () => {
    const emitter = new Emitter(FRAMEWORK_REGISTRY.keras_3);
    emitter.render = (_, graph) => {
        assert.ok(!('framework' in graph));
        assert.ok(!('x' in graph.nodes[0]));
        assert.deepEqual(graph.nodes[0].params.shape, [3, 32, 32]);
        assert.ok(graph.edges.every(edge => edge.inputIndex === 0));
        return 'rendered';
    };
    const nodes = MODELS.small_cnn.nodes.map(node => ({...node, x: 30}));
    const source = {...MODELS.small_cnn, nodes, framework: emitter.framework};
    assert.equal(emitter.generate(source), 'rendered');
    assert.equal(source.edges[0].inputIndex, undefined);
});

for (const [modelId, model] of Object.entries(MODELS)) {
    for (const frameworkId of Object.keys(EMITTERS)) {
        test(`${modelId} matches golden output for ${frameworkId}`, () => {
            const graph = { ...model, framework: FRAMEWORK_REGISTRY[frameworkId] };
            const actual = EMITTERS[frameworkId].generate(graph);
            const goldenFile = new URL(`${modelId}.${frameworkId}.py`, GOLDEN_DIR);

            if (UPDATE || !existsSync(goldenFile)) {
                writeFileSync(goldenFile, actual);
                if (!UPDATE) assert.fail(`Golden file created: ${goldenFile.pathname}. Review it, then re-run.`);
                return;
            }
            // Normalise line endings so a CRLF checkout on Windows still compares equal.
            const expected = readFileSync(goldenFile, 'utf8').replace(/\r\n/g, '\n');
            assert.equal(actual, expected);
        });
    }
}

test('generated code has no warnings for valid sample models', () => {
    for (const model of Object.values(MODELS)) {
        for (const frameworkId of Object.keys(EMITTERS)) {
            const code = EMITTERS[frameworkId].generate({ ...model, framework: FRAMEWORK_REGISTRY[frameworkId] });
            assert.doesNotMatch(code, /# Warning:/, `${model.modelName} / ${frameworkId}`);
        }
    }
});
