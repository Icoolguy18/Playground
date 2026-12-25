import {executionPlan} from "../graph/executionPlan.js";
import {translateLayer} from "../constants/FrameworkMap.js";

// The execution plan retains Input for both targets, even when its only
// representation in Python is a forward argument.
export function buildPlan(graph, framework) {
    const plan = executionPlan(graph, framework.layout);
    const steps = [];
    if (!plan.issues.length) {
        for (const step of plan.steps) {
            const layer = translateLayer(step.type, step.params, framework, step.inputShapes[0]?.length);
            if (!layer) continue;
            const activation = step.params.activation;
            steps.push({...step, ...layer, activation: activation === "none" ? null : activation});
        }
    }
    return {...plan, steps, warnings: []};
}
