import { HALF_ROAD, TRACK_SAMPLE_LENGTH, track } from './track.js';

const laneCenter = HALF_ROAD * .46;
const sampleCount = track.length - 1;

export function laneSteering({ x, z }, yaw, speed, road, laneSide) {
  const nearest = track[road.trackIndex];
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const alignment = cos * nearest.rx - sin * nearest.rz;
  if (road.distance > HALF_ROAD || speed < 1 || Math.abs(alignment) < .45) return null;

  const offset = (x - nearest.x) * nearest.rx + (z - nearest.z) * nearest.rz;
  const side = laneSide ?? (Math.sign(offset) || Math.sign(alignment));
  const ahead = (4.8 + speed * .32) / TRACK_SAMPLE_LENGTH;
  const index = (road.trackIndex + ahead * Math.sign(alignment) + sampleCount) % sampleCount;
  const first = track[Math.floor(index)];
  const second = track[Math.ceil(index)];
  const blend = index % 1;
  const targetX = (first.x + first.rx * laneCenter * side) * (1 - blend) + (second.x + second.rx * laneCenter * side) * blend;
  const targetZ = (first.z + first.rz * laneCenter * side) * (1 - blend) + (second.z + second.rz * laneCenter * side) * blend;
  const dx = targetX - x;
  const dz = targetZ - z;

  // Pure pursuit gives the yaw rate of a circle through the point ahead in the lane.
  const maxYawRate = Math.min(speed * .074, 2.35);
  const yawRate = -2 * speed * (dx * cos - dz * sin) / (dx * dx + dz * dz);
  return { side, steering: Math.max(-1, Math.min(1, yawRate / maxYawRate)), maxYawRate };
}
