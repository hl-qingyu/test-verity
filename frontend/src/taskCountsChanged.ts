export const taskCountsEvent = 'verity:task-counts-changed';

export function taskCountsChanged(projectId: number) {
  window.dispatchEvent(new CustomEvent(taskCountsEvent, { detail: projectId }));
}
