export const ROLE = Object.freeze({
    REQUIRED: "required",
    OPTIONAL: "optional",
    INFERRED: "inferred",
});

export const TYPE = Object.freeze({
    INT: "int",
    FLOAT: "float",
    TUPLE: "tuple",
    ENUM: "enum",
    AXIS: "axis",
});

export const AXIS = Object.freeze({
    BATCH: "batch", CHANNEL: "channel", FEATURE: "feature", HEIGHT: "height", WIDTH: "width"
})

const WHOLE_NUMBER = /^-?\d+$/;

class ParamType {
    constructor(id, description) {
        this.id = id;
        this.description = description;
    }

    // Text from the input box (or a default from the catalog) -> real value. Throws if invalid.
    parse(raw, spec) {
        throw new Error(`${this.id}.parse() is not implemented`);
    }

    // Real value -> Python source text for the emitters.
    format(value, spec) {
        return String(value);
    }
}

export class int extends ParamType {
    constructor() {
        super(TYPE.INT, "A whole number, e.g. 32");
    }

    parse(raw) {
        const text = String(raw).trim();
        if (!WHOLE_NUMBER.test(text)) {
            throw new Error(`"${raw}" is not a whole number`);
        }
        return Number(text);
    }
}

export class float extends ParamType {
    constructor() {
        super(TYPE.FLOAT, "A decimal number, e.g. 0.5");
    }

    parse(raw) {
        const text = String(raw).trim();
        const value = Number(text);
        if (text === "" || !Number.isFinite(value)) {
            throw new Error(`"${raw}" is not a number`);
        }
        return value;
    }

    format(value) {
        // Keep it a float in Python: 1 -> 1.0
        return Number.isInteger(value) ? value.toFixed(1) : String(value);
    }
}

export class tuple extends ParamType {
    constructor() {
        super(TYPE.TUPLE, "Comma-separated whole numbers, e.g. 3, 224, 224");
    }

    parse(raw) {
        if (Array.isArray(raw)) return raw; // catalog defaults are already arrays
        const parts = String(raw)
            .replace(/[()\[\]\s]/g, "")
            .split(",")
            .filter(part => part !== "");
        if (parts.length === 0 || !parts.every(part => WHOLE_NUMBER.test(part))) {
            throw new Error(`"${raw}" is not a list of whole numbers`);
        }
        return parts.map(Number);
    }

    format(value) {
        // Python needs the trailing comma for a one-element tuple: (10,)
        return value.length === 1 ? `(${value[0]},)` : `(${value.join(", ")})`;
    }
}

// `enum` is a reserved word in JavaScript, so this class can't be called enum.
export class choice extends ParamType {
    constructor() {
        super(TYPE.ENUM, "One value from a fixed list of options");
    }

    parse(raw, spec) {
        const text = String(raw).trim();
        const options = spec?.options ?? [];
        if (!options.includes(text)) {
            throw new Error(`"${raw}" must be one of: ${options.join(", ")}`);
        }
        return text;
    }

    format(value) {
        return JSON.stringify(value); // "relu" -> "relu" with quotes, a valid Python string
    }
}

export class axis extends ParamType {
    constructor() {
        super(TYPE.AXIS, "A named tensor dimension (channel, feature, height, width)");
    }
    parse(raw) {
        const text = String(raw).trim();
        const names = Object.values(AXIS)
        if (!names.includes(text)) {
            throw new Error(`"${raw}" must be one of: ${names.join(", ")}`);
        }
        return text;
    }
}


export const PARAM_TYPES = Object.freeze({
    [TYPE.INT]: new int(),
    [TYPE.FLOAT]: new float(),
    [TYPE.TUPLE]: new tuple(),
    [TYPE.ENUM]: new choice(),
    [TYPE.AXIS]: new axis()
});