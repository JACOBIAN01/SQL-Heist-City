import { describe, expect, it } from 'vitest';
import { applyCameraSpot, CAMERA_SPOTS } from './cameraSpots';

describe('camera spots', () => {
  it('have names of their own', () => {
    expect(new Set(CAMERA_SPOTS.map((s) => s.name)).size).toBe(CAMERA_SPOTS.length);
  });

  it('fill in the place, the hour and the weather', () => {
    const params = new URLSearchParams('view=night');
    expect(applyCameraSpot(params)?.name).toBe('night');
    expect(params.get('at')).toBe('-96,60,0,0.4');
    expect(params.get('hour')).toBe('22');
    expect(params.get('weather')).toBe('clear');
  });

  it('leave alone what the address says itself, and do nothing without a known name', () => {
    const params = new URLSearchParams('view=night&hour=3');
    applyCameraSpot(params);
    expect(params.get('hour')).toBe('3');
    const other = new URLSearchParams('view=nowhere');
    expect(applyCameraSpot(other)).toBeUndefined();
    expect(other.has('at')).toBe(false);
  });
});
