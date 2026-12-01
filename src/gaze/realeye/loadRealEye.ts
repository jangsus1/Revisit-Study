const PACKAGE = 'https://cdn.jsdelivr.net/npm/@realeye-io/webcam-eyetracker-light-open@1.1.0';
const LOADED_EVENT = 'revisit-realeye-loaded';

/** jsDelivr's ESM build of RealEye 1.1.0 resolves @mediapipe/tasks-vision 0.10.35, so its wasm must match. */
export const REALEYE_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';

export interface RealEyeDetection {
  boundingBox: unknown;
  keypoints: unknown;
  allLandmarks?: unknown[];
  blendshapes?: Record<string, number>;
  headPose?: unknown;
  /** MediaPipe's column-major 4 x 4 face transform, one column per array. */
  transformationMatrix?: number[][];
}

export interface RealEyeTracker {
  initialize(): Promise<void>;
  detectFace(image: ImageData): RealEyeDetection | null;
  getConfig(): { eyeWidth?: number; eyeHeight?: number };
  dispose(): void;
}

export interface RealEyeFeatures {
  extractCombinedFeatures(image: ImageData, box: unknown, keypoints: unknown, useLandmarks: boolean, landmarks: unknown,
    width: number, height: number, eyeWidth: number, eyeHeight: number, blendshapes: unknown, headPose: unknown): number[];
  extractAugmentedFeatures(image: ImageData, box: unknown, keypoints: unknown, landmarks: unknown,
    width: number, height: number, eyeWidth: number, eyeHeight: number, blendshapes: unknown, headPose: unknown): number[][];
  setAugmentationOffsets(offsets: [number, number][]): void;
}

export interface RealEyeModules {
  WebcamETLight: new (config: object) => RealEyeTracker;
  features: RealEyeFeatures;
}

let loading: Promise<RealEyeModules> | null = null;

/**
 * Loads RealEye Webcam EyeTracker Light Open (AGPL-3.0 or commercial license) from jsDelivr through a module
 * script, so it is never bundled with reVISit.
 */
export function loadRealEye(timeoutMs = 60000): Promise<RealEyeModules> {
  if (loading) return loading;
  loading = new Promise<RealEyeModules>((resolve, reject) => {
    const script = document.createElement('script');
    let timer: ReturnType<typeof setTimeout>;
    const onLoaded = (event: Event) => {
      clearTimeout(timer);
      resolve((event as CustomEvent<RealEyeModules>).detail);
    };
    const fail = (error: Error) => {
      clearTimeout(timer);
      window.removeEventListener(LOADED_EVENT, onLoaded);
      script.remove();
      reject(error);
    };
    timer = setTimeout(() => fail(new Error('Timed out loading RealEye')), timeoutMs);
    window.addEventListener(LOADED_EVENT, onLoaded, { once: true });
    script.type = 'module';
    script.textContent = [
      `import { WebcamETLight } from '${PACKAGE}/+esm';`,
      `import * as features from '${PACKAGE}/dist/lib/features/FeatureExtractor.js/+esm';`,
      `window.dispatchEvent(new CustomEvent('${LOADED_EVENT}', { detail: { WebcamETLight, features } }));`,
    ].join('\n');
    script.addEventListener('error', () => fail(new Error('Could not load RealEye')));
    document.head.appendChild(script);
  });
  loading.catch(() => { loading = null; });
  return loading;
}
