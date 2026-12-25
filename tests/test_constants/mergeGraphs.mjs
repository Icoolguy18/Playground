// The raw input fans out to two transforms, a residual sum and the final join.
export function mergeGraph(shape = [3], dim = "feature") {
    const nodes = [
        {id:"x", type:"Input", params:{shape}},
        {id:"positive", type:"ReLU"},
        {id:"masked", type:"Dropout", params:{p:0.25}},
        {id:"residual", type:"Add"},
        {id:"joined", type:"Concat", params:{dim}}
    ].map(node => ({...node, name:node.id}));
    const edges = [
        ["x","positive",0], ["x","masked",0],
        ["x","residual",1], ["positive","residual",0], ["masked","residual",2],
        ["x","joined",1], ["residual","joined",0]
    ].map(([fromNodeId, toNodeId, inputIndex]) => ({fromNodeId, toNodeId, inputIndex}));
    return {modelName:"ResidualJoin", nodes, edges};
}
