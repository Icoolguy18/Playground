# Model Playground

Model Playground is a browser-based, drag-and-drop builder for neural network models. You place layers on a canvas, wire them together into a graph, and the app generates the matching model definition in **PyTorch** or **Keras / TensorFlow**, which you can copy or download as a `.py` file.

It is written in plain JavaScript using native ES modules. There is no build step, no framework and no runtime dependencies. Everything runs in the browser; a small Node server is only used to serve the files locally.

The current integration supports single-input, single-output graphs with branches and ordered merges. See [Known limitations](#known-limitations).

## Features

- **Component browser** with eleven layers in five groups, searchable by name, group or description:
  - Input & reshaping: `Input`, `Flatten`
  - Feature layers: `Conv2d`, `MaxPool2d`, `Linear`
  - Regularization & normalization: `Dropout`, `BatchNorm2d`
  - Merge layers: `Add`, `Concat`
  - Activations: `ReLU`, `Softmax`
- **Add layers** by clicking a card or dragging it onto the canvas. Each node starts with sensible default parameters that you can edit inline.
- **Move nodes** by dragging them; their connections follow.
- **Connect layers** by dragging from a node's output socket to another node's input socket. Self-connections and duplicate connections are ignored.
- **Delete** a node with its ✕ button (its connections are removed too), or click a connection to select it and press `Delete` / `Backspace` to remove it.
- **Clear** the whole workspace in one click.
- **Model settings:** set the model name and pick the target framework (PyTorch 2.x or Keras 3). ONNX is shown in the list but disabled (planned).
- **Code drawer:** generates code from the current graph, refreshes as you edit while open, and lets you copy it to the clipboard or download it as `<ModelName>.py`.

## Canvas controls

Drag empty space to pan in any direction. Scroll to pan vertically or hold Shift to pan horizontally. Use **+** and **−** to zoom about the view centre, or Ctrl + scroll to zoom at the pointer. The outline follows the graph and expands when layers are placed beyond it. **Centre and fit graph** brings the architecture into view without changing its saved positions. **Auto align layers** arranges layers from top to bottom in connection order, groups parallel branches side by side and updates the exported positions.

## Inspecting and exporting a graph

Select a layer or wire to open **Info**. **View code** opens **Code** in the same right-hand pane. Close each tab independently or press **Escape** to close the pane. Click empty canvas to clear the selection. Each card links to the selected framework and the corresponding TensorFlow documentation. Choose **JSON** or **XML** beside **Export graph** to download the current architecture, including its canvas layout. Trained weights are outside the graph.

Both formats use schema version 1. The root holds `schemaVersion`, `modelName`, `framework`, `layout`, `layers` and `connections`.

| Card | Fields |
| --- | --- |
| Layer | `id`, `name`, `type`, `x`, `y`, `params`, `inferred`, `inputShape`, `inputShapes` (merges), `outputShape`, `parameters`, `description`, `documentation`, `tensorflowDocumentation` |
| Connection | `fromNodeId`, `toNodeId`, `inputIndex`, `from`, `to`, `shape`, `description`, `documentation`, `tensorflowDocumentation` |

`inputIndex` is a zero-based position at the destination. Each layer has its own sequence. Canvas wires take their positions in connection order. Removing a wire closes the gap and reconnecting it places it last. Earlier version 1 records without this field use their order in the edge list.

Endpoint IDs identify layers. The names in `from` and `to` are for display. Shapes omit the batch dimension. Unresolved shapes and counts use JSON null. XML uses a `modelGraph` root, typed scalar and array elements marked with `kind`, and repeated `layer`, `connection` or `item` elements.

## Tensor shapes

Enter images as `(channels, height, width)` on the canvas. The Input layer's `params.shape` keeps this order across framework switches. Inferred layer and wire shapes follow the exported `layout`. Earlier exports without that field used channel-first shapes. Vectors and matrices keep their original dimension order.

Linear and Dense project the last dimension. For the same canvas input and ten output features, switching frameworks can therefore change which dimension the model projects.

| Target | Input tensor | Output tensor | Trainable parameters |
| --- | --- | --- | --- |
| PyTorch | (3, 224, 224) | (3, 224, 10) | 2,250 |
| Keras | (224, 224, 3) | (224, 224, 10) | 40 |

The shape engine supports ordered merge inputs. Add requires equal shapes. Concat requires equal ranks and matching sizes outside the chosen axis. The feature axis means the last sample dimension. Choose channel for an image's channel axis. Connect each branch to the same merge socket. The Info tab lists the shapes in connection order, counting from one. JSON and XML store zero-based indices.

For a residual connection, wire Input to ReLU, then wire both Input and ReLU to Add. The result is x + ReLU(x). To combine a feature map with a flat vector, flatten the feature map first, connect both vectors to Concat with the feature axis selected, and feed the joined vector into Linear.

The `parameters.trainable` count includes biases and affine offsets. `reusedAcrossPositions` counts distinct parameters applied at multiple positions within one sample, such as a convolution kernel and its bias. This is a subset of the trainable count. `sharedAcrossLayers` is zero because each layer owns its parameters. Branching a tensor does not tie weights.

## Graph representation (v0.31)

Code generation and graph cards both start from `buildGraphIR` in `frontend/graph/graphIR.js`. The snapshot copies the model name, node IDs, names, operation types, parameters and ordered connections. The editor owns canvas positions and the caller selects the framework. The exported cards combine these with the snapshot.

Use `inputsOf(graph, nodeId)` to read incoming connections in slot order. Explicit indices survive edge list reordering. Unindexed edges take the next available slot, skipping reserved indices.

`frontend/graph/operations.js` defines input counts. Input accepts zero, the current processing layers accept one, and Add and Concat require at least two. Snapshots preserve incomplete or invalid connections for validation. A successful graph export does not establish that the generated model can run.

## Graph validation (v0.32)

Select **Validate graph** to open the Validation tab. It updates as you edit. Dashed outlines identify affected layers, and dashed wires mark invalid input counts, slot assignments and cycles. You can still edit the graph and export JSON or XML.

The validator checks layer identity, operation types, endpoints, input counts, ordered slots, cycles, reachability and outputs. Each diagnostic includes a code, severity, message and affected node IDs. A single output may feed several branches. A Linear layer can receive only one input.

Python export currently requires one Input and one output. Multiple outputs produce a warning and block Python export because the emitters would otherwise discard branches. Unsupported merges and unresolved shapes also disable copying and downloading Python. Fix the graph to restore both controls. Passing these checks does not verify numerical correctness or runtime compatibility.

## Getting started

Requirements: [Node.js](https://nodejs.org/) 18 or newer (the server and tests use the built-in `fetch` and `node:test`).

```bash
npm install   # installs the test-only dependency (linkedom)
npm start     # serves the app on http://127.0.0.1:4173
```

Open http://127.0.0.1:4173 in your browser. Both `/` and the root `index.html` redirect to `frontend/playground.html`.

The app has to be served over HTTP because browsers block ES module imports from `file://` URLs, so opening the HTML file directly does not work. To use another port, set `PORT` (for example `PORT=8080 npm start`, or `$env:PORT=8080; npm start` in PowerShell).

## Running the tests

```bash
npm test
```

This runs every `tests/*.test.mjs` file with Node's built-in test runner. The suite covers graph planning, validation, layout, framework mappings, generated code and editor interactions. Additional checks include the following.

| File | What it checks |
| --- | --- |
| `tests/graphHelpers.test.mjs` | Topological sort: dependency order, branching graphs, isolated nodes and an empty graph. |
| `tests/edge.test.mjs` | Connections: creating, selecting and deleting a single wire, and that `ModelState` edges stay in sync. Uses `linkedom` to fake the DOM. |
| `tests/server.test.mjs` | The dev server: the root redirect works and the page, its CSS and every imported JS module are reachable over HTTP. |

### Numerical smoke tests

Run `python tests/runtime_smoke.py` with Node, NumPy, PyTorch and Keras 3 installed. The script uses the PyTorch backend for Keras by default. It generates both implementations of a three-branch residual graph and compares their outputs with NumPy for vector, channel, height and width joins. It runs only repository test fixtures.

## How it works

The app keeps the visual graph (DOM nodes and SVG wires) separate from the model data, and generates code only from the model data.

1. **Adding a layer.** `ComponentBrowser` builds the palette from `LAYER_CATALOG`. A click or drop calls `NodeManager.spawnNode()`, which renders the node and registers `{ id, type, params, x, y }` in `ModelState`.
2. **Connecting layers.** `ConnectionManager` draws the SVG Bézier wire and records the edge `{ fromNodeId, toNodeId }` in `ModelState`.
3. **Change notification.** Any change to the graph dispatches a `modelGraphUpdated` window event. `main.js` listens for it and refreshes the code drawer if it is open.
4. **Execution planning.** The validator checks the snapshot. The planner resolves tensor dimensions and visits shared nodes once in dependency order. Each step receives its arguments in input slot order.
5. **Translation and emission.** The framework map resolves parameter names, runtime axes and call styles. Keras takes a list of inputs for both merges. PyTorch calls torch.cat or reduces the inputs with torch.add in forward.

`ModelState`, `ConnectionManager` and `CodeDrawer` are single shared instances (module-level singletons), so every component works on the same graph.

## Project structure

- `frontend/graph/` holds the graph representation, operation contracts, validation, tensor layout and execution planner.
- `frontend/constants/` holds framework mappings and parameter helpers.
- `frontend/util/` handles graph traversal, shape inference and card exports.
- `frontend/emitters/` translates plans and renders Python.
- `frontend/components/` contains the editor, layer catalogue, state and canvas controls.

## Known limitations

- **Single input and output.** Multiple internal branches must converge before export.
- **Partial shape inference.** Disconnected layers, cycles and multiple incoming connections can leave shapes unknown.
- **Local session.** Reloading clears the graph. Download the graph or generated code before leaving.
- **No training or execution.** The app only generates code. It checks graph structure but does not execute or train models.
- **ONNX export** is listed but disabled.

## Branch workflow

Keep stable releases on `mainline`. Integrate the architecture changes on `v0.30`. Start each component on a temporary `feature/<component>` branch from the integration tip. Review its incremental commits and tests before merging. Record the reviewed milestone with an annotated version tag on the integrated commit. Retire the feature branch after the merge. Use explicit `refs/tags/...` for historical milestones that also have a branch of the same name.

## Roadmap

1. **TODO** Import JSON and XML graphs, validate their schema and restore layers, positions and connections.
2. Later, a Java backend and further export targets.
