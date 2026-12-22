export type TourTargetId =
  | 'hero'
  | 'wallets'
  | 'quickActions'
  | 'headerActions'
  | 'transactions'
  | 'tabBarPlus'
  | 'tabBarNav';

export interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type MeasureFn = (callback: (x: number, y: number, width: number, height: number) => void) => void;

const targetRegistry = new Map<TourTargetId, MeasureFn>();

export function registerTourTarget(id: TourTargetId, measureFn: MeasureFn): void {
  targetRegistry.set(id, measureFn);
}

export function unregisterTourTarget(id: TourTargetId): void {
  targetRegistry.delete(id);
}

export function measureTourTarget(id: TourTargetId): Promise<SpotlightRect | null> {
  const fn = targetRegistry.get(id);
  if (!fn) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 250);

    try {
      fn((x, y, width, height) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (width > 2 && height > 2 && Number.isFinite(x) && Number.isFinite(y)) {
          resolve({ x, y, width, height });
        } else {
          resolve(null);
        }
      });
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        resolve(null);
      }
    }
  });
}
