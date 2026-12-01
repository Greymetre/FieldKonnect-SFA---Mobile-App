import { NativeModules, Platform } from 'react-native';

export type MockLocationResult = {
  isMock: boolean;
  /** false when the check could not run (no permission, GPS off, timeout). */
  checked: boolean;
  reason?: string;
  latitude?: number;
  longitude?: number;
};

const { MockLocationDetector } = NativeModules;

type Listener = (isMock: boolean) => void;
const listeners = new Set<Listener>();

/** Subscribe to fake-GPS detections reported from anywhere in the app. */
export const subscribeToMockLocation = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const notify = (isMock: boolean) => listeners.forEach(listener => listener(isMock));

/** Call when a position from Geolocation came back mocked; shows the blocking popup. */
export const reportMockLocation = () => notify(true);

/**
 * True when a @react-native-community/geolocation position was produced by a
 * fake GPS app (Android exposes `mocked`). Also reports it to the guard.
 */
export const isPositionMocked = (position: any): boolean => {
  const mocked = Boolean(position?.mocked ?? position?.coords?.mocked);
  if (mocked) reportMockLocation();
  return mocked;
};

let inFlight: Promise<MockLocationResult> | null = null;

export const checkMockLocation = (): Promise<MockLocationResult> => {
  if (!MockLocationDetector?.checkMockLocation) {
    return Promise.resolve({ isMock: false, checked: false, reason: 'unavailable' });
  }
  if (inFlight) return inFlight;

  inFlight = (MockLocationDetector.checkMockLocation() as Promise<MockLocationResult>)
    .then(result => {
      // Only a successful check may change the state; a failed check (e.g. no
      // fix indoors) keeps whatever was decided before.
      if (result?.checked) notify(Boolean(result.isMock));
      return result;
    })
    .catch(() => ({ isMock: false, checked: false, reason: 'error' }))
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
};

export const openDeveloperSettings = async () => {
  if (Platform.OS !== 'android' || !MockLocationDetector?.openDeveloperSettings) return;
  try {
    await MockLocationDetector.openDeveloperSettings();
  } catch {
    // ignore
  }
};
