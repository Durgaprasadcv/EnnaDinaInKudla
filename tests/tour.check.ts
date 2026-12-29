// Run with `npm run check:tour`. The practice drive joins up, ends at the gate, and its marker leads along the road to each stop.
import { PRACTICE_TOUR, tourDestination, tourGuide } from '../src/world/driveTour';

let from = { x: -4.8, y: 0, z: 13.2 };
for (const leg of PRACTICE_TOUR) {
  if (Math.hypot(leg.points[0] - from.x, leg.points[2] - from.z) > 0.1) throw new Error(`${leg.name} does not start where the last leg ended`);
  const stop = tourDestination(leg);
  let steps = 0;
  for (; Math.hypot(from.x - stop.x, from.z - stop.z) > 6; steps++) {
    if (steps > 2000) throw new Error(`${leg.name}: the marker never leads there`);
    const to = tourGuide(leg, from), d = Math.hypot(to.x - from.x, to.z - from.z);
    from = { x: from.x + (to.x - from.x) / d, y: 0, z: from.z + (to.z - from.z) / d };
  }
  from = stop;
}
if (Math.hypot(from.x + 4.8, from.z - 13.2) > 0.1) throw new Error('The drive does not end at home');
// Off the road, the marker leads back to it before showing the way on
const lost = tourGuide(PRACTICE_TOUR[0], { x: 20, y: 0, z: 60 });
if (Math.abs(lost.x - 20) > 1 || Math.abs(lost.z - 18) > 1) throw new Error('Lost drivers are not led back to the road');
console.log('tour check ok');
