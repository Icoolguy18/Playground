import { AXIS, PARAM_TYPES, ROLE, TYPE } from "../../constants/LayerHelpers.js";

// How a stored value appears in a text box: tuples as (3, 224, 224), everything else as plain text.
function display(value) {
    return Array.isArray(value) ? PARAM_TYPES[TYPE.TUPLE].format(value) : String(value);
}

// Builds a dropdown with one option per allowed value and selects the current one.
function makeSelect(options, value) {
    const select = document.createElement("select");
    for (const optionValue of options) {
        const option = document.createElement("option");
        option.value = optionValue;
        option.textContent = optionValue;
        option.selected = optionValue === value;
        select.appendChild(option);
    }
    return select;
}

// Returns the control for one param, or null when the param has no box (inferred).
export function createParamControl(name, spec, value) {
    if (spec.role === ROLE.INFERRED) return null;

    let control;
    if (spec.type === TYPE.ENUM) {
        control = makeSelect(spec.options, value);
    } else if (spec.type === TYPE.AXIS) {
        control = makeSelect(spec.options ?? Object.values(AXIS), value);
    } else {
        control = document.createElement("input");
        control.type = "text";

        if (value == null) {
            // Empty box: the grey hint shows the default, or "auto" when the framework decides.
            control.value = "";
            control.placeholder = spec.default == null ? "auto" : display(spec.default);
        } else {
            control.value = display(value);
        }
    }

    control.classList.add("node-param-input");
    control.dataset.param = name;
    control.title = spec.description ?? "";

    return control;
}
