import { inject, TransferState } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { UNIT_KEY } from './prerendered-unit.helper';

export const unitExistsGuard: CanMatchFn = () => {
  const state = inject(TransferState);
  if (state.get(UNIT_KEY, undefined) !== null) return true;
  state.remove(UNIT_KEY);
  return false;
};
