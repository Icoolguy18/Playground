import { LAYER_CATALOG } from "./Constants.js";

function createCard(type, definition, onAdd) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "layer-card";
    card.draggable = true;
    card.dataset.type = type;
    card.dataset.kind = definition.kind;
    card.title = definition.description;
    card.setAttribute("aria-label", `Add ${type}`);

    const info = document.createElement("span");
    info.className = "layer-info";

    const badge = document.createElement("span");
    badge.className = `layer-icon-badge ${definition.badgeClass}`;
    badge.textContent = definition.code;
    badge.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "layer-name";
    name.textContent = type;
    const targets = definition.targets;
    if (targets && (!targets.keras_3 || !targets.pytorch_2)) {
        const only = targets.keras_3 ? "Keras" : "PyTorch";
        const label = document.createElement("small");
        label.textContent = only + " only";
        name.append(label);
        card.setAttribute("aria-label", "Add " + type + ", " + only + " only");
        card.title += " " + only + " only.";
    }

    const addMark = document.createElement("span");
    addMark.className = "drag-handle";
    addMark.textContent = "+";
    addMark.setAttribute("aria-hidden", "true");

    info.append(badge, name);
    card.append(info, addMark);
    card.addEventListener("click", () => onAdd(type));
    return card;
}

function createGroup(title, expanded) {
    const section = document.createElement("details");
    section.className = "category-group";
    section.toggleAttribute("open", expanded);
    const heading = document.createElement("summary");
    heading.className = "category-title";
    const count = document.createElement("span");
    count.className = "category-count";
    heading.append(title, count);
    section.append(heading);
    return {section, count, entries: [], expanded};
}

export function initComponentBrowser(onAdd) {
    const palette = document.getElementById("paletteList");
    const search = document.getElementById("layerSearch");
    const support = document.getElementById("layerSupport");
    const emptyResult = document.getElementById("noSearchResults");
    const groups = new Map();
    palette.replaceChildren();

    for (const [type, definition] of Object.entries(LAYER_CATALOG)) {
        const {group, kind, aliases, targets} = definition;
        if (!groups.has(group)) {
            const category = createGroup(group, groups.size === 0);
            groups.set(group, category);
            palette.append(category.section);
        }
        const category = groups.get(group);
        const card = createCard(type, definition, onAdd);
        const searchText = [type, group, kind, aliases, card.title].join(" ").toLowerCase();
        category.entries.push({card, searchText, targets});
        category.section.append(card);
    }

    // Remember the user's open categories while search temporarily reveals matches.
    let searching = false;
    function filterOperators() {
        const query = search.value.trim().toLowerCase();
        const filter = support.value;
        let total = 0;
        for (const group of groups.values()) {
            const {section, count, entries} = group;
            let matches = 0;
            for (const {card, targets, searchText} of entries) {
                const compatible = !targets || filter === "all" || (filter === "shared"
                    ? targets.keras_3 && targets.pytorch_2 : targets[filter]);
                card.hidden = !compatible || !searchText.includes(query);
                if (!card.hidden) matches++;
            }
            if (query && !searching) group.expanded = section.hasAttribute("open");
            if (query || searching) section.toggleAttribute("open", query ? matches > 0 : group.expanded);
            section.hidden = matches === 0;
            count.textContent = String(matches);
            total += matches;
        }
        searching = Boolean(query);
        emptyResult.hidden = total > 0;
        palette.parentElement.scrollTop = 0;
    }

    search.addEventListener("input", filterOperators);
    support.addEventListener("change", filterOperators);
    filterOperators();
}
