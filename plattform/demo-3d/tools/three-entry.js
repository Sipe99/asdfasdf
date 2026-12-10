// Einstieg für das gebündelte three.js (three + die benötigten Zusatzmodule) – erzeugt mit tools/vendor-three.mjs
export * from "three";
export { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
export { OrbitControls } from "three/addons/controls/OrbitControls.js";
export { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
export { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
