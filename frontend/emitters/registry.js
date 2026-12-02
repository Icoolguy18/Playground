import {FRAMEWORK_REGISTRY} from "../components/Constants.js";
import {PyTorchEmitter} from "./PyTorchEmitter.js";
import {KerasEmitter} from "./KerasEmitter.js";

// One emitter per framework id. Adding a framework = one subclass + one line here.
export const EMITTERS = {
    pytorch_2: new PyTorchEmitter(FRAMEWORK_REGISTRY.pytorch_2),
    keras_3: new KerasEmitter(FRAMEWORK_REGISTRY.keras_3),
};