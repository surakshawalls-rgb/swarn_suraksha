import { inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// A dashboard link is a one-time instruction, never a persistent list filter.
export function activityTarget() {
  const params = inject(ActivatedRoute).snapshot.queryParamMap;
  let pending = params.get('record');
  return (businessId: string) => {
    if (!pending) return null;
    const id = pending;
    pending = null;
    if (params.get('business') !== businessId || !uuid.test(id)) {
      throw new Error('This link is unavailable in the current business.');
    }
    return id;
  };
}
