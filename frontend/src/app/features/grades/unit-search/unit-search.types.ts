import { RecordUnit } from '../engine/grade-record.types';

export type FoundUnit = Pick<
  RecordUnit,
  'code' | 'name' | 'level' | 'creditPoints'
>;

export interface Search {
  status: 'idle' | 'loading' | 'done' | 'failed';
  units: FoundUnit[];
}
