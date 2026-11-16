import { simulate } from './statistics.js';

self.onmessage = ({ data }) => {
  try {
    const result = simulate(data.draws, data.iterations, data.seed, progress => self.postMessage({ type: 'progress', progress }));
    self.postMessage({ type: 'complete', result });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
