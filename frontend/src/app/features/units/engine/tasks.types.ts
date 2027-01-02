export type TaskKind =
  | 'exam'
  | 'test'
  | 'writing'
  | 'project'
  | 'presenting'
  | 'exercise';

export interface Task {
  kind: TaskKind;
  name: string;
  weight: number;
  hurdle: boolean;
}
