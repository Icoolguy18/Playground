import assert from 'node:assert/strict';
import test from 'node:test';

import { inferShapes, SHAPE_RULES } from '../frontend/util/shapeInference.js';
import { LAYER_CATALOG } from '../frontend/components/Constants.js';
import { ROLE } from '../frontend/constants/LayerHelpers.js';

const node = (id, type, params = {}) => ({ id, type, params });
const chain = (...ids) => ids.slice(1).map((toNodeId, i) => ({ fromNodeId: ids[i], toNodeId }));

test('image projections use the last physical dimension of the target layout', () => {
    const nodes = [node('x', 'Input', {shape: [3, 224, 224]}), node('y', 'Linear', {out_features: 10})];
    const run = layout => inferShapes(nodes, chain('x', 'y'), layout).get('y');
    assert.deepEqual(run('channels_last'), {
        inShape: [224, 224, 3], outShape: [224, 224, 10], inferred: {in_features: 3}
    });
    assert.deepEqual(run('channels_first').outShape, [3, 224, 10]);
    assert.equal(run('channels_first').inferred.in_features, 224);
});

test('non-square image dimensions stay distinct through convolution, pooling and normalisation', () => {
    const nodes = [node('x','Input',{shape:[3,12,20]}),
        node('c','Conv2d',{kernel_size:3, out_channels:5}),
        node('p','MaxPool2d',{kernel_size:2}), node('n','BatchNorm2d'), node('f','Flatten')];
    const edges = chain('x','c','p','n','f');
    const shapes = inferShapes(nodes, edges, 'channels_last');
    assert.deepEqual(shapes.get('c').outShape, [10,18,5]);
    assert.equal(shapes.get('c').inferred.in_channels, 3);
    assert.deepEqual(shapes.get('n').outShape, [5,9,5]);
    assert.equal(shapes.get('n').inferred.num_features, 5);
    assert.deepEqual(shapes.get('f').outShape, [225]);
});

test('invalid spatial parameters and unavailable axes cannot yield plausible shapes', () => {
    assert.equal(SHAPE_RULES.MaxPool2d([3,8,8], {kernel_size:2, stride:0}).outShape, null);
    assert.equal(SHAPE_RULES.Softmax([10], {dim:'height'}).outShape, null);
    assert.equal(SHAPE_RULES.Linear([10], {out_features:-3}).outShape, null);
});

test('infers every shape and inferred param along a conv -> linear chain', () => {
    const nodes = [
        node('in', 'Input', { shape: [3, 32, 32] }),
        node('conv', 'Conv2d', { out_channels: 16, kernel_size: 3, stride: null }),
        node('bn', 'BatchNorm2d'),
        node('pool', 'MaxPool2d', { kernel_size: 2, stride: null }),
        node('flat', 'Flatten'),
        node('fc', 'Linear', { out_features: 10 }),
        node('soft', 'Softmax', { dim: 'feature' })
    ];
    const shapes = inferShapes(nodes, chain('in', 'conv', 'bn', 'pool', 'flat', 'fc', 'soft'));

    assert.deepEqual(shapes.get('in'), { inShape: null, outShape: [3, 32, 32], inferred: {} });
    assert.deepEqual(shapes.get('conv'), { inShape: [3, 32, 32], outShape: [16, 30, 30], inferred: { in_channels: 3 } });
    assert.deepEqual(shapes.get('bn'), { inShape: [16, 30, 30], outShape: [16, 30, 30], inferred: { num_features: 16 } });
    assert.deepEqual(shapes.get('pool'), { inShape: [16, 30, 30], outShape: [16, 15, 15], inferred: {} });
    assert.deepEqual(shapes.get('flat'), { inShape: [16, 15, 15], outShape: [3600], inferred: {} });
    assert.deepEqual(shapes.get('fc'), { inShape: [3600], outShape: [10], inferred: { in_features: 3600 } });
    assert.deepEqual(shapes.get('soft').outShape, [10]);
});

test('result does not depend on the order nodes were created in', () => {
    const nodes = [
        node('fc', 'Linear', { out_features: 4 }),
        node('flat', 'Flatten'),
        node('in', 'Input', { shape: [2, 3] })
    ];
    const shapes = inferShapes(nodes, chain('in', 'flat', 'fc'));
    assert.deepEqual(shapes.get('fc').inferred, { in_features: 6 });
});

test('explicit strides are used, empty strides fall back to framework defaults', () => {
    assert.deepEqual(SHAPE_RULES.Conv2d([1, 10, 10], { out_channels: 4, kernel_size: 3, stride: 2 }).outShape, [4, 4, 4]);
    assert.deepEqual(SHAPE_RULES.Conv2d([1, 10, 10], { out_channels: 4, kernel_size: 3, stride: null }).outShape, [4, 8, 8]);
    assert.deepEqual(SHAPE_RULES.MaxPool2d([1, 10, 10], { kernel_size: 3, stride: null }).outShape, [1, 3, 3]);
});

test('nodes not connected to an Input stay unknown, and so does everything after them', () => {
    const nodes = [node('relu', 'ReLU'), node('fc', 'Linear', { out_features: 10 })];
    const shapes = inferShapes(nodes, chain('relu', 'fc'));
    assert.deepEqual(shapes.get('relu'), { inShape: null, outShape: null, inferred: {} });
    assert.deepEqual(shapes.get('fc'), { inShape: null, outShape: null, inferred: {} });
});

test('a unary node with two inputs remains unresolved', () => {
    const nodes = [
        node('a', 'Input', { shape: [8] }),
        node('b', 'Input', { shape: [8] }),
        node('relu', 'ReLU')
    ];
    const edges = [{ fromNodeId: 'a', toNodeId: 'relu' }, { fromNodeId: 'b', toNodeId: 'relu' }];
    assert.equal(inferShapes(nodes, edges).get('relu').outShape, null);
});

function merge(type, shapes, dim, layout = 'channels_first') {
    const sources = shapes.map((shape, i) => node(String(i), 'Input', {shape}));
    const edges = sources.map(({id}, inputIndex) => ({fromNodeId: id, toNodeId: 'm', inputIndex}));
    return inferShapes([...sources, node('m', type, {dim})], edges.reverse(), layout).get('m');
}

test('Concat preserves slot order and resolves named axes in both layouts', () => {
    const images = [[2,8,6], [5,8,6], [3,8,6]];
    const chw = merge('Concat', images, 'channel');
    assert.deepEqual(chw.inShapes, images);
    assert.deepEqual(chw.outShape, [10,8,6]);
    assert.deepEqual(merge('Concat', images, 'channel', 'channels_last').outShape, [8,6,10]);
    assert.deepEqual(merge('Concat', [[4], [7]], 'feature').outShape, [11]);
    assert.equal(merge('Concat', images, 'width').outShape, null);
    assert.equal(merge('Concat', [[3,8,6], [4]], 'feature').outShape, null);
    assert.equal(merge('Concat', [[3], [4]], 'batch').outShape, null);
});

test('residual Add requires matching shapes and propagates to the next operation', () => {
    const nodes = [node('x','Input',{shape:[8]}), node('y','Linear',{out_features:8}),
        node('sum','Add'), node('out','Linear',{out_features:2})];
    const edges = [...chain('x','y','sum','out'), ...chain('x','sum')];
    assert.equal(inferShapes(nodes, edges).get('out').inferred.in_features, 8);
    assert.equal(merge('Add', [[8], [1]]).outShape, null);
    assert.equal(merge('Add', [[8]]).outShape, null);
    assert.equal(merge('Add', [[8], null]).outShape, null);
});

test('impossible shapes become unknown instead of 0 or NaN', () => {
    // kernel bigger than the image
    assert.equal(SHAPE_RULES.Conv2d([3, 2, 2], { out_channels: 8, kernel_size: 3, stride: null }).outShape, null);
    assert.equal(SHAPE_RULES.MaxPool2d([3, 1, 1], { kernel_size: 2, stride: null }).outShape, null);
    // 2d layers after Flatten
    assert.equal(SHAPE_RULES.Conv2d([784], { out_channels: 8, kernel_size: 3, stride: null }).outShape, null);
    assert.equal(SHAPE_RULES.MaxPool2d([784], { kernel_size: 2, stride: null }).outShape, null);
    assert.equal(SHAPE_RULES.BatchNorm2d([784], {}).outShape, null);
});

test('every catalog layer has a rule, and each rule infers exactly the INFERRED params', () => {
    const sampleInput = [4, 8, 8];
    const sampleParams = { shape: [4, 8, 8], out_channels: 2, kernel_size: 3, stride: null, out_features: 5, p: 0.5, dim: 'feature' };

    for (const [type, definition] of Object.entries(LAYER_CATALOG)) {
        assert.ok(SHAPE_RULES[type], `missing shape rule for ${type}`);
        const expected = Object.entries(definition.params)
            .filter(([, spec]) => spec.role === ROLE.INFERRED)
            .map(([name]) => name)
            .sort();
        const sample = definition.kind === 'merge' ? [sampleInput, sampleInput] : sampleInput;
        const { inferred } = SHAPE_RULES[type](sample, sampleParams);
        assert.deepEqual(Object.keys(inferred).sort(), expected, `${type} inferred params`);
    }
});
