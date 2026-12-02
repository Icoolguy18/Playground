import { FRAMEWORK_REGISTRY } from "./Constants.js";

export const modelState = new class ModelState{
    constructor() {
        this.modelName = "CustomModel";
        this.framework = FRAMEWORK_REGISTRY.pytorch_2;
        this.nodes = new Map(); //Key: nodeId, Value: { id, name, type, params, x, y }
        this.edges = [];
    }

    setModelName(name){
        this.modelName = name;
    }

    setFramework(frameworkKey){
        if (FRAMEWORK_REGISTRY[frameworkKey]) {
            this.framework = FRAMEWORK_REGISTRY[frameworkKey];
        }
    }

    addNode(nodeData){
        this.nodes.set(nodeData.id, nodeData);
    }

    addEdge(fromNodeId, toNodeId){
        const exists = this.edges.some(e => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId);
        if (!exists) {
            this.edges.push({fromNodeId, toNodeId});
        }
    }

    removeNode(nodeId){
        this.nodes.delete(nodeId);
        this.edges = this.edges.filter(e => e.fromNodeId !== nodeId && e.toNodeId !== nodeId);
    }

    removeEdge(fromNodeId, toNodeId){
        // todo: [Read] The earlier code deleted all the edges from {fromNodeId} and to {toNodeId}.
        //       The code read delete each node which starts from the node and also delete each edge
        //       to this node. The updated version is more explicit. This defines keep everything that
        //       not exactly this edge. Also check De Morgan's version.D
        this.edges = this.edges.filter(e => !(e.fromNodeId === fromNodeId && e.toNodeId === toNodeId));
    }

    getGraph(){
        return{

            modelName: this.modelName,
            framework: this.framework,
            nodes: Array.from(this.nodes.values()),
            edges: this.edges,
        }
    }
}