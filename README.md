# Model Playground

The working builder opens at `frontend/playground.html`. Its finalized UI is Neural / paper clay: a left-to-right tensor canvas, a categorized component browser and a selection-driven Settings / Details inspector.

## Run locally

Install the test dependency once with `npm install`, then run:

```
npm start
```

Open http://127.0.0.1:4173. The app itself uses native browser modules and has no runtime package dependencies. A local server is needed for those modules; opening the HTML directly is not supported.

Run checks with `npm test`.

## Working features

- Click or drag any of the nine current operators onto the canvas.
- Connect output and input sockets by dragging, clicking, or using Enter / Space on focused sockets. Escape cancels an unfinished connection.
- Select an operator to edit parameters in Settings; inspect derived shapes, counts, connections and JSON in Details.
- Move operators, zoom, fit the graph, choose curved or orthogonal connections, or arrange operators in dependency order.
- Collapse Components and Inspector independently from the canvas toolbar. Canvas focus hides both panels and the overview rows, then restores the previous layout when you exit. Selection continues updating while the inspector stays hidden.
- Expand Model options & color key for framework, connection routing and role colors. The canvas fills the remaining window; panels scroll independently and become drawers on smaller screens.
- Load a connected encoder example from the empty canvas.
- Generate, copy and export PyTorch or Keras / TensorFlow model definitions. Incomplete or invalid graphs disable copy/export and explain what needs attention.

The existing `ModelState`, `NodeManager`, `ConnectionManager`, drag/drop component, code drawer and emitters are the live implementation. There is no second production graph state. Semantic colors come from `node-groups.js`; shape estimates use `util/analyzeGraph.js`.

## Scope

Shapes assume channel-first tensors and omit the batch dimension. Only the exposed scalar operator parameters are supported. The current operators accept one upstream tensor; explicit merge operators are not implemented. Export accepts one Input tensor and can return multiple terminal tensors when a graph branches. Keras Flatten export supports `start_dim=1`.

Training options, optimizer/loss execution, persistent custom-function stores and ONNX export are planned. They are labeled accordingly. Graph edits live in memory for the current session; export code before leaving. No training is run by the browser, and the generated code has not been executed against installed ML frameworks as part of these checks.

The earlier selectable design studies remain in `frontend/reference.html` and `frontend/neural-paper.html`. They are references, not the production entry point. The portfolio at `portfolio/index.html` is unchanged.
