import assert from 'node:assert/strict';
import test from 'node:test';

import { FRAMEWORK_MAP, translateLayer, runtimeAxis } from '../frontend/constants/FrameworkMap.js';
import { FRAMEWORK_REGISTRY, LAYER_CATALOG } from '../frontend/components/Constants.js';

const torch = FRAMEWORK_REGISTRY.pytorch_2;
const keras = FRAMEWORK_REGISTRY.keras_3;

test('merge contracts distinguish function, reduction and layer calls', () => {
    assert.deepEqual(translateLayer('Concat', {dim:'channel'}, torch, 3), {
        className:'torch.cat', invocation:'listFunction', kwargs:[['dim','1']]
    });
    assert.deepEqual(translateLayer('Concat', {dim:'channel'}, keras, 3), {
        className:'layers.Concatenate', invocation:'listLayer', kwargs:[['axis','-1']]
    });
    assert.equal(translateLayer('Add', {}, torch).invocation, 'binaryReduction');
    assert.equal(translateLayer('Add', {}, keras).invocation, 'listLayer');
    assert.deepEqual(translateLayer('Concat', {}, torch).kwargs, [['dim','1']]);
});

test('runtime axes include batch and agree with the image layout', () => {
    const axes = ['batch', 'channel', 'height', 'width', 'feature'];
    assert.deepEqual(axes.map(dim => runtimeAxis(dim, 3, torch.layout)), [0, 1, 2, 3, -1]);
    assert.deepEqual(axes.map(dim => runtimeAxis(dim, 3, keras.layout)), [0, -1, 1, 2, -1]);
    assert.throws(() => runtimeAxis('height', 1, torch.layout), /No height axis/);
});

test('Conv2d -> Keras renames params and drops inferred and default ones', () => {
    const result = translateLayer('Conv2d', {
        in_channels: 3,
        out_channels: 32,
        kernel_size: 3,
        stride: null,
        activation: 'relu'
    }, keras);

    assert.deepEqual(result, {
        className: 'layers.Conv2D',
        kwargs: [['filters', '32'], ['kernel_size', '3'], ['activation', '"relu"']]
    });
});

test('Conv2d -> PyTorch keeps torch names and leaves activation for forward()', () => {
    const result = translateLayer('Conv2d', {
        in_channels: 3,
        out_channels: 32,
        kernel_size: 3,
        stride: 2,
        activation: 'relu'
    }, torch);

    assert.deepEqual(result, {
        className: 'nn.Conv2d',
        kwargs: [['in_channels', '3'], ['out_channels', '32'], ['kernel_size', '3'], ['stride', '2']]
    });
});

test('inferred params with no value yet are skipped, not printed as undefined', () => {
    const result = translateLayer('Linear', { out_features: 10, activation: 'none' }, torch);
    assert.deepEqual(result.kwargs, [['out_features', '10']]);
});

test('Softmax feature axis is dim=1 in PyTorch and axis=-1 in Keras', () => {
    assert.deepEqual(translateLayer('Softmax', { dim: 'feature' }, torch).kwargs, [['dim', '1']]);
    assert.deepEqual(translateLayer('Softmax', { dim: 'feature' }, keras).kwargs, [['axis', '-1']]);
});

test('Dropout p becomes Keras rate and stays a float', () => {
    assert.deepEqual(translateLayer('Dropout', { p: 0.5 }, keras).kwargs, [['rate', '0.5']]);
    assert.deepEqual(translateLayer('Dropout', { p: 1 }, torch).kwargs, [['p', '1.0']]);
});

test('Input has no PyTorch layer', () => {
    assert.equal(translateLayer('Input', { shape: [3, 224, 224] }, torch), null);
});

test('every catalog param has a mapping in every framework', () => {
    for (const [frameworkId, layers] of Object.entries(FRAMEWORK_MAP)) {
        for (const [layerType, definition] of Object.entries(LAYER_CATALOG)) {
            assert.ok(layerType in layers, `${frameworkId} is missing layer ${layerType}`);
            const layerMap = layers[layerType];
            if (layerMap === null) continue;
            for (const paramName of Object.keys(definition.params)) {
                assert.ok(paramName in layerMap.params, `${frameworkId}.${layerType} is missing param ${paramName}`);
            }
        }
    }
});
