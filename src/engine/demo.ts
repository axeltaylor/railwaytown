import { routesOf } from '../world/layout';
import { demoLayout } from '../world/demo';
import { createView } from './view';

export function startDemo(host: HTMLElement, christmas = false) {
  const town = demoLayout(christmas);
  const routes = routesOf(town);
  const route = routes[0];
  const view = createView(host, { demo: true, snowy: christmas });
  view.rebuild(town, routes);
  let travel = route.length * 0.76;
  view.train(route, travel);
  view.render();

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  let frame = 0;
  function tick(now: number) {
    if (now - last >= 1000 / 30) {
      const moved = Math.min((now - last) / 1000, 0.1) * 55;
      travel = (travel + moved) % route.length;
      view.train(route, travel, moved, true);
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
