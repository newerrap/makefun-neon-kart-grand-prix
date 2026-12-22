// Track generation and geometry queries only -- no drawing, no browser. The track is a fixed
// sequence of segments (classic pseudo-3D racer technique): each has a curve (bend strength) and
// a y (height, for hills), built from a handful of named pieces so the layout reads as real road
// features (straights, sweeping curves, chicanes, a hill) rather than noise. Deterministic: the
// same seeded `random` always builds the same lap, which is what makes `?seed=N` reproducible.
import { ROAD } from './config.js';

function addSegment(segments, curve, y, decoration, pad) {
  segments.push({ curve, y, decoration: decoration || null, pad: !!pad });
}

function addStretch(segments, count, curve, yStart, yEnd, decoratePeriod, padAt) {
  for (let i = 0; i < count; i += 1) {
    const t = count <= 1 ? 0 : i / (count - 1);
    const y = yStart + (yEnd - yStart) * (t * t * (3 - 2 * t));
    let decoration = null;
    if (decoratePeriod && i % decoratePeriod === 0) {
      const side = (segments.length / decoratePeriod) % 2 < 1 ? -1 : 1;
      decoration = { kind: (segments.length % 7 === 0) ? 'pole' : 'palm', side, variant: segments.length % 3 };
    }
    const pad = padAt != null && i === padAt;
    addSegment(segments, curve, y, decoration, pad);
  }
}

/** Builds one lap's worth of segments as a sequence of recognizable road features. */
function buildLapSegments() {
  const segments = [];
  addStretch(segments, 60, 0, 0, 0, 6);
  addStretch(segments, 40, 2.1, 0, 220, 5, 20);
  addStretch(segments, 50, 2.1, 220, 220, 5);
  addStretch(segments, 40, -2.4, 220, 0, 5);
  addStretch(segments, 50, 0, 0, 0, 6, 25);
  addStretch(segments, 24, 3.4, 0, 0, 4);
  addStretch(segments, 18, -3.4, 0, 0, 4);
  addStretch(segments, 24, 3.4, 0, 0, 4);
  addStretch(segments, 40, 0, 0, -150, 5);
  addStretch(segments, 50, -1.6, -150, -150, 5, 30);
  addStretch(segments, 40, 0, -150, 0, 5);
  addStretch(segments, 44, 1.4, 0, 0, 5, 18);
  while (segments.length < ROAD.totalSegments) addSegment(segments, 0, 0, null);
  return segments.slice(0, ROAD.totalSegments);
}

export function createTrack() {
  const segments = buildLapSegments();
  const segmentLength = ROAD.segmentLength;
  const trackLength = segments.length * segmentLength;

  function segmentAt(z) {
    let index = Math.floor(z / segmentLength) % segments.length;
    if (index < 0) index += segments.length;
    return segments[index];
  }

  function curveAt(z) {
    return segmentAt(z).curve;
  }

  return {
    segments,
    segmentLength,
    trackLength,
    laps: ROAD.laps,
    segmentAt,
    curveAt,
  };
}
