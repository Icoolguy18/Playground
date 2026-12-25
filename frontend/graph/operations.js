import {LAYER_CATALOG} from "../components/Constants.js";

// Existing layers consume one input unless the catalogue states otherwise.
export const INPUT_COUNTS = Object.freeze(Object.fromEntries(
    Object.entries(LAYER_CATALOG).map(([type, layer]) => {
        const count = type === "Input" ? 0 : 1;
        const contract = layer.kind === "merge" ? {min: 2, max: layer.maxInputs ?? null} :
            {min: count, max: count};
        return [type, Object.freeze(contract)];
    })
));
