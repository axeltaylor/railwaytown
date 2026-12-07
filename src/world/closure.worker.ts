import { findClosure } from './closure';
import type { Layout } from './layout';

self.onmessage = ({ data }: MessageEvent<{ layout: Layout; routeIndex: number }>) => {
  self.postMessage(findClosure(data.layout, data.routeIndex));
};
