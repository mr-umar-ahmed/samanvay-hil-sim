import type { OccupancyZone, TrackRoute, TrainPose } from './types';

export interface PolyPoint {
  x: number;
  y: number;
  dist: number;
}

export interface TrackGeometryModel {
  branchALength: number;
  branchBLength: number;
  totalLengthA: number;
  totalLengthB: number;
  branchSwitchDist: number;
  branchMergeDistA: number;
  branchMergeDistB: number;
  svgPathOuterLoop: string;
  svgPathTrackAMain: string;
  svgPathTrackBReroute: string;
  svgPathTrackBBranchOnly: string;
  samplePose: (branch: TrackRoute, distPx: number) => TrainPose;
  getZoneFromDist: (branch: TrackRoute, distPx: number) => OccupancyZone;
}

const APPROACH_START_X = 200;
const TURNOUT_TOE_X = 295;
const MERGE_X = 815;
const EAST_TANGENT_X = 900;
const TRACK_A_Y = 205;
const TRACK_B_Y = 85;
const RETURN_Y = 365;
const LOOP_RADIUS = 80; // (365 - 205) / 2 = 80, center y = 285
const LOOP_CENTER_Y = 285;

const DIVERGE_END_X = 415;
const MERGE_START_X = 695;

function cubicBezier(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function buildPolyWithDistances(rawPoints: Array<{ x: number; y: number }>): PolyPoint[] {
  const result: PolyPoint[] = [];
  let accum = 0;
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (i > 0) {
      const prev = rawPoints[i - 1];
      accum += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    }
    result.push({ x: pt.x, y: pt.y, dist: accum });
  }
  return result;
}

function samplePolyline(poly: PolyPoint[], distPx: number): TrainPose {
  const total = poly[poly.length - 1].dist;
  const wrapped = ((distPx % total) + total) % total;

  // Binary search for segment
  let lo = 0;
  let hi = poly.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (poly[mid].dist <= wrapped && wrapped <= poly[mid + 1].dist) {
      lo = mid;
      break;
    }
    if (poly[mid].dist < wrapped) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const idx = Math.min(Math.max(0, lo), poly.length - 2);
  const a = poly[idx];
  const b = poly[idx + 1];
  const segLen = Math.max(1e-5, b.dist - a.dist);
  const t = (wrapped - a.dist) / segLen;

  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

  return { x, y, angleDeg };
}

function buildTrackGeometry(): TrackGeometryModel {
  const approachPts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= 12; i++) {
    approachPts.push({
      x: APPROACH_START_X + ((TURNOUT_TOE_X - APPROACH_START_X) * i) / 12,
      y: TRACK_A_Y,
    });
  }

  // Branch A straight (295 -> 815)
  const branchAPts: Array<{ x: number; y: number }> = [];
  for (let i = 1; i <= 40; i++) {
    branchAPts.push({
      x: TURNOUT_TOE_X + ((MERGE_X - TURNOUT_TOE_X) * i) / 40,
      y: TRACK_A_Y,
    });
  }

  // Branch B diverging curve + straight + merging curve
  const branchBPts: Array<{ x: number; y: number }> = [];
  const p0 = { x: TURNOUT_TOE_X, y: TRACK_A_Y };
  const p1 = { x: 345, y: TRACK_A_Y };
  const p2 = { x: 365, y: TRACK_B_Y };
  const p3 = { x: DIVERGE_END_X, y: TRACK_B_Y };
  for (let i = 1; i <= 24; i++) {
    branchBPts.push(cubicBezier(p0, p1, p2, p3, i / 24));
  }
  for (let i = 1; i <= 24; i++) {
    branchBPts.push({
      x: DIVERGE_END_X + ((MERGE_START_X - DIVERGE_END_X) * i) / 24,
      y: TRACK_B_Y,
    });
  }
  const m0 = { x: MERGE_START_X, y: TRACK_B_Y };
  const m1 = { x: 745, y: TRACK_B_Y };
  const m2 = { x: 765, y: TRACK_A_Y };
  const m3 = { x: MERGE_X, y: TRACK_A_Y };
  for (let i = 1; i <= 24; i++) {
    branchBPts.push(cubicBezier(m0, m1, m2, m3, i / 24));
  }

  // Common return loop from MERGE_X (815, 205) back to APPROACH_START_X (200, 205)
  const returnPts: Array<{ x: number; y: number }> = [];
  for (let i = 1; i <= 8; i++) {
    returnPts.push({
      x: MERGE_X + ((EAST_TANGENT_X - MERGE_X) * i) / 8,
      y: TRACK_A_Y,
    });
  }
  // East semicircle: -90deg -> +90deg
  for (let i = 1; i <= 28; i++) {
    const theta = -Math.PI / 2 + (Math.PI * i) / 28;
    returnPts.push({
      x: EAST_TANGENT_X + Math.cos(theta) * LOOP_RADIUS,
      y: LOOP_CENTER_Y + Math.sin(theta) * LOOP_RADIUS,
    });
  }
  // Bottom return straight (900 -> 200)
  for (let i = 1; i <= 40; i++) {
    returnPts.push({
      x: EAST_TANGENT_X - ((EAST_TANGENT_X - APPROACH_START_X) * i) / 40,
      y: RETURN_Y,
    });
  }
  // West semicircle: +90deg -> +270deg
  for (let i = 1; i <= 28; i++) {
    const theta = Math.PI / 2 + (Math.PI * i) / 28;
    returnPts.push({
      x: APPROACH_START_X + Math.cos(theta) * LOOP_RADIUS,
      y: LOOP_CENTER_Y + Math.sin(theta) * LOOP_RADIUS,
    });
  }

  const polyA = buildPolyWithDistances([...approachPts, ...branchAPts, ...returnPts]);
  const polyB = buildPolyWithDistances([...approachPts, ...branchBPts, ...returnPts]);

  const branchSwitchDist = TURNOUT_TOE_X - APPROACH_START_X; // 95
  const branchALength = MERGE_X - TURNOUT_TOE_X; // 520
  const branchMergeDistA = branchSwitchDist + branchALength; // 615

  // Compute exact Track B branch length
  const branchOnlyPoly = buildPolyWithDistances([
    { x: TURNOUT_TOE_X, y: TRACK_A_Y },
    ...branchBPts,
  ]);
  const branchBLength = branchOnlyPoly[branchOnlyPoly.length - 1].dist;
  const branchMergeDistB = branchSwitchDist + branchBLength;

  const totalLengthA = polyA[polyA.length - 1].dist;
  const totalLengthB = polyB[polyB.length - 1].dist;

  const svgPathOuterLoop = [
    `M ${APPROACH_START_X} ${TRACK_A_Y}`,
    `L ${EAST_TANGENT_X} ${TRACK_A_Y}`,
    `A ${LOOP_RADIUS} ${LOOP_RADIUS} 0 0 1 ${EAST_TANGENT_X} ${RETURN_Y}`,
    `L ${APPROACH_START_X} ${RETURN_Y}`,
    `A ${LOOP_RADIUS} ${LOOP_RADIUS} 0 0 1 ${APPROACH_START_X} ${TRACK_A_Y}`,
  ].join(' ');

  const svgPathTrackAMain = `M ${TURNOUT_TOE_X} ${TRACK_A_Y} L ${MERGE_X} ${TRACK_A_Y}`;

  const svgPathTrackBBranchOnly = [
    `M ${TURNOUT_TOE_X} ${TRACK_A_Y}`,
    `C 345 ${TRACK_A_Y}, 365 ${TRACK_B_Y}, ${DIVERGE_END_X} ${TRACK_B_Y}`,
    `L ${MERGE_START_X} ${TRACK_B_Y}`,
    `C 745 ${TRACK_B_Y}, 765 ${TRACK_A_Y}, ${MERGE_X} ${TRACK_A_Y}`,
  ].join(' ');

  const svgPathTrackBReroute = svgPathTrackBBranchOnly;

  return {
    branchALength,
    branchBLength,
    totalLengthA,
    totalLengthB,
    branchSwitchDist,
    branchMergeDistA,
    branchMergeDistB,
    svgPathOuterLoop,
    svgPathTrackAMain,
    svgPathTrackBReroute,
    svgPathTrackBBranchOnly,
    samplePose(branch, distPx) {
      return branch === 'TRACK_B'
        ? samplePolyline(polyB, distPx)
        : samplePolyline(polyA, distPx);
    },
    getZoneFromDist(branch, distPx) {
      const total = branch === 'TRACK_B' ? totalLengthB : totalLengthA;
      const d = ((distPx % total) + total) % total;
      const mergeDist = branch === 'TRACK_B' ? branchMergeDistB : branchMergeDistA;

      if (d < branchSwitchDist - 35) return 'APPROACH';
      if (d <= branchSwitchDist + 32) return 'TURNOUT';
      if (d <= mergeDist - 15) {
        return branch === 'TRACK_B' ? 'TRACK_B_LOOP' : 'TRACK_A_MAIN';
      }
      return 'RETURN_LOOP';
    },
  };
}

export const TRACK_GEOMETRY = buildTrackGeometry();

export const BENCH_LANDMARKS = {
  approachStartX: APPROACH_START_X,
  turnoutToeX: TURNOUT_TOE_X,
  mergeX: MERGE_X,
  trackAY: TRACK_A_Y,
  trackBY: TRACK_B_Y,
  returnY: RETURN_Y,
  signalAX: 350,
  signalBX: 430,
  floodZoneStartX: 435,
  floodZoneEndX: 575,
  debrisZoneStartX: 605,
  debrisZoneEndX: 725,
};
