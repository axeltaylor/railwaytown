import { routesOf, starterLayout } from '../world/layout';
import { createView } from './view';

export function startDemo(host: HTMLElement) {
  const town = starterLayout();
  town.segments.push({ kind: 'left', variant: 'meadow' });
  town.scenery.push(
    { kind: 'pond', x: -72, z: 15 },
    { kind: 'water-tower', x: 118, z: -153 },
    { kind: 'tree', x: -169, z: -111 },
    { kind: 'tree', x: 157, z: 109 },
    { kind: 'tree', x: 183, z: 90 },
  );
  const routes = routesOf(town);
  const route = routes[0];
  const view = createView(host, { demo: true });
  view.rebuild(town, routes);
  let travel = route.length * 0.76;
  view.train(route, travel);
  view.render();

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  let frame = 0;
  function tick(now: number) {
    if (now - last >= 1000 / 30) {
      travel = (travel + Math.min((now - last) / 1000, 0.1) * 55) % route.length;
      view.train(route, travel);
      view.render();
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function updateMotion() {
    cancelAnimationFrame(frame);
    if (!document.hidden && !reduced.matches) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  const resize = new ResizeObserver(() => view.render());
  resize.observe(host);
  document.addEventListener('visibilitychange', updateMotion);
  reduced.addEventListener('change', updateMotion);
  updateMotion();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    reduced.removeEventListener('change', updateMotion);
    document.removeEventListener('visibilitychange', updateMotion);
    view.dispose();
  };
}
