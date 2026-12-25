# Model Playground

Design a neural network on a canvas, inspect the tensors moving between layers and generate Python for **PyTorch 2** or **Keras 3**. Model Playground runs in the browser using native JavaScript modules. The local Node.js server serves static files. Model design and code generation need no application backend.

**v1.00 release goal** — draw a model, export it, reopen it in either graph format and continue editing with a wider selection of layers. The table distinguishes the [merged v0.30 implementation](https://github.com/Icoolguy18/Playground/commit/256b3ea5a3bbea9b5bb9e4b2ca670479e3675c69) from the features implemented on the v0.40 branch for v1.00.

| Capability | v0.30 | v0.40 implementation |
| --- | --- | --- |
| Visual editor, canvas controls and component search | Available | Retained |
| Inspect nodes, connections, tensor shapes and parameter counts | Available | Retained for every supported layer |
| Branches, residual addition and ordered concatenation | Available | Preserved across import and export |
| Generate, copy and download Python | PyTorch 2 and Keras 3 | Same targets with per-layer compatibility checks |
| Export editable architecture data | JSON and XML, schema v1 | Backward-compatible graph export |
| Open saved architectures | Export only | Import JSON or XML and restore the canvas |
| Component catalogue | Eleven operations | 56 operations including target-specific entries |

## Run locally

Install [Node.js](https://nodejs.org/) 18 or newer. From the repository root, run the following commands.

```bash
npm ci
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). The root redirects to `frontend/playground.html`. Serve the app over HTTP so the browser can load its modules. To change the port in PowerShell, run `$env:PORT=8080; npm start`. There is no build step.

## Build your first model

1. Set the model name and choose **PyTorch** or **Keras / TensorFlow**. The Keras target generates standalone Keras 3 imports.
2. Search the palette by name, group or description. Click or drag **Input**, **Conv2d**, **Flatten**, **Linear** and **Softmax** onto the canvas.
3. Drag from each output socket to the next input. Set the input shape to `[3, 224, 224]` and the linear output width to `10`. Edit parameters directly on the nodes.
4. Select a layer or wire to open **Info**. Check the incoming and outgoing shapes, inferred dimensions, parameter counts and documentation links.
5. Open **View code**. Switch targets to compare the generated definitions. Resolve any reported issues, then copy the code or download `<ModelName>.py`.
6. Use **Export graph** to download JSON or XML before leaving the page. Reloading clears the workspace. Use **Import graph** to reopen a saved architecture.

### Find a layer

Open a category to see its layer cards. The number beside each category counts matching layers. **Input & reshaping** starts open. Search reveals matches across categories and clearing the text restores the groups you had open.

Use **All layers**, **Both frameworks**, **Supports PyTorch** or **Supports Keras** to narrow the palette. This filter leaves the model's target framework unchanged. Target-specific layers are labelled on their cards.

### Original components

| Group | Operations |
| --- | --- |
| Input and reshaping | `Input`, `Flatten` |
| Feature extraction and prediction | `Conv2d`, `MaxPool2d`, `Linear` |
| Regularisation and normalisation | `Dropout`, `BatchNorm2d` |
| Activations | `ReLU`, `Softmax` |
| Merges | `Add`, `Concat` |

One output can feed several branches. Connect each branch to the same merge socket. **Add** requires equal shapes. **Concat** joins tensors along a chosen axis and requires matching dimensions elsewhere. Choose the channel axis for image channels and the feature axis for flattened vectors. Reconnecting a wire puts it last.

### Components added in v0.40

The browser lists 43 operations available on both targets, three PyTorch-only options and ten Keras-only options. Target-specific cards display the framework. Switching targets keeps every node and blocks Python export if the target lacks a mapping.

| Availability | New operations |
| --- | --- |
| Both, activations | Sigmoid, Tanh, ReLU6, GELU, SELU, CELU, SiLU, Mish, Hardsigmoid, Hardswish, Hardtanh, Softsign, Softplus, LogSigmoid, Tanhshrink, Hardshrink, Softshrink, Identity, LeakyReLU, ELU, LogSoftmax |
| Both, image operations and regularisation | AvgPool2d, GlobalAvgPool2d, GlobalMaxPool2d, ZeroPad2d, Upsample, Dropout2d, AlphaDropout |
| Both, merges | Multiply, Maximum, Minimum, Subtract |
| PyTorch only | RReLU, Threshold, FeatureAlphaDropout |
| Keras only | Exponential, SparsePlus, SquarePlus, SparseSigmoid, Sparsemax, GaussianDropout, GaussianNoise, ActivityRegularization, Rescaling, Average |

Subtract takes exactly two ordered inputs. Global pools retain singleton spatial dimensions. Upsampling uses nearest neighbours. LogSoftmax uses the final runtime dimension, which differs between image layouts. Some activations require a recent Keras 3 release. The catalogue covers selected parameter configurations. Recurrent state, attention with distinct input roles and arbitrary custom functions remain outside this release.

### Canvas and inspection

| Action | Control |
| --- | --- |
| Pan | Drag empty canvas, scroll vertically or hold Shift while scrolling horizontally |
| Zoom | Use **+** or **−** around the view centre, or Ctrl + scroll around the pointer |
| Bring the graph into view | **Centre and fit graph** preserves saved node positions |
| Rearrange layers | **Auto align layers** groups parallel branches and updates saved positions |
| Move or remove a layer | Drag the node or use its delete control. Removing a node removes its wires |
| Remove a connection | Select the wire and press Delete or Backspace |
| Inspect or dismiss | Select a component, click empty canvas to deselect, close either **Info** or **Code** independently, or press Escape to close the pane |
| Start over | Clear the workspace after exporting any work you want to keep |

Layer and connection cards include framework and TensorFlow references. Trainable counts include biases and affine offsets. Reusing a convolution at several spatial positions does not create extra weights. Sending one tensor to two branches does not tie their layers’ weights.

## Save and reopen a graph

Both exports use schema version 1. The file records `modelName`, `framework`, `layout`, `layers` and `connections` alongside `schemaVersion`. Layer records include IDs, names, types, coordinates and parameters. Connections identify their endpoints by ID and use a zero-based `inputIndex` at each destination. The inspector displays positions starting at one.

The canvas records image inputs in channel-first order without a batch dimension. Cards report shapes in the target layout. Shape estimates, parameter counts, descriptions and documentation accompany the graph. XML uses a `modelGraph` root and typed values. JSON represents unresolved dimensions and counts with `null`.

Choose **Import graph**, select an exported JSON or XML file, check the preview and confirm **Replace graph**. The editor restores positions, settings and input order, then recalculates shapes and counts. Export any unsaved work before replacing it. Limits are 5 MiB, 1,000 layers and 5,000 wires. Use schema v1 files from Model Playground. Framework checkpoints and arbitrary XML or JSON formats are unsupported. Incomplete graphs can be repaired before generating Python. A failed import leaves the open canvas intact.

Graph files describe architecture. They contain no trained weights, optimiser state or dataset. Generated Python is a separate download.

## How generation works

The editor stores nodes and edges in `ModelState`. A graph update refreshes open views. `buildGraphIR` takes a snapshot and assigns input slots. Validation checks identities, endpoints, input counts, reachability and cycles. Shape inference follows dependencies in the selected layout. The execution plan records each operation and its ordered arguments. The framework map translates names, parameters and axes before an emitter writes Python.

Python export currently requires one external input and one output. Invalid connections, unresolved shapes and unsupported operations block copying and downloading Python. Graph export remains available for drafts. The browser does not execute or train models, transfer weights or export ONNX.

## Test the project

```bash
npm test
```

The Node.js suite covers editor interactions, canvas controls, graph ordering, validation, inference, framework mappings, generated code and the static server. `linkedom` provides a DOM for editor tests.

For numerical checks on v0.30 and later, install NumPy, PyTorch and Keras 3 in your Python environment and keep Node.js on the path.

```bash
python tests/runtime_smoke.py
python tests/catalogue_smoke.py
```

The smoke test compares generated residual and concatenation examples with NumPy. Keras uses the PyTorch backend by default. The catalogue test runs all 77 supported new layer and target combinations. Set `$env:KERAS_BACKEND="tensorflow"` in PowerShell before starting Python to check TensorFlow. Both backend configurations passed with Keras 3.15.1 and PyTorch 2.14.1.

## Development and design

| Location | Responsibility |
| --- | --- |
| `frontend/components/` | Canvas, palette, model state, nodes, wires and inspection |
| `frontend/graph/` | Graph snapshot, operation contracts, validation, tensor layout and planning |
| `frontend/constants/` | Parameter definitions and framework translation |
| `frontend/util/` | Graph traversal, shapes, cards and XML serialisation |
| `frontend/emitters/` | Target-specific Python generation |
| `tests/` and `scripts/` | Automated checks, fixtures and development server |

- [v0.30 design and worked model](https://github.com/Icoolguy18/Playground/blob/61e90db000068e95eed286ff2475794a8ba9d718/DesignDocs/dec-2026/v0.30.md)
- [v0.40 design for graph import and catalogue expansion](DesignDocs/dec-2026/v0.40.md)
- [v0.30 and v0.40 walkthrough with code references](DesignDocs/dec-2026/v0.30-v0.40-walkthrough.md)

Keep stable changes on `mainline`. Integrate a feature series on its version branch, review component branches in small commits and tag verified milestones. Use explicit `refs/tags/` names where a historical branch shares the same name.
