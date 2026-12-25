const reserved = new Set(("False None True and as assert async await break class continue def del elif else except finally for from " +
    "global if import in is lambda nonlocal not or pass raise return try while with yield self nn torch keras layers super forward").split(" "));

export function validIdentifier(value) {
    return typeof value === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) && !reserved.has(value);
}
