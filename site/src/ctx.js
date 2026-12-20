// Зведений контекст для status.js з поточних даних.
import { feedbackFor, tasks, textFor } from './data.js';
import { queued, sentLocal } from './queue.js';
import { local } from './hooks.js';

export function statusCtx() {
  return {
    tasks: tasks(),
    textFor,
    feedbackFor,
    queuedIds: queued().map((q) => q.id),
    sentLocal: sentLocal(),
    seenFeedback: local('seen', {}),
  };
}
