import { inject, Injectable } from '@angular/core';
import { GetUnitService } from '@features/units/get-unit.service';
import { IAssessment } from '@features/units/unit.schema';
import { catchError, map, Observable, of, timeout } from 'rxjs';
import { unitProgress } from './engine/grade-math';
import { HandbookTasks, RecordTask } from './engine/grade-record.types';

const LONGEST_WAIT = 3000;

const taskFrom = (
  { name, weight, hurdle }: IAssessment,
  index: number
): RecordTask => ({
  id: index + 1,
  name,
  weight: weight ?? 0,
  marks: [null],
  outOf: 100,
  hurdle: hurdle ? 0 : null,
  guess: null,
});

@Injectable({ providedIn: 'root' })
export class HandbookTasksService {
  private readonly units = inject(GetUnitService);

  tasksOf(code: string): Observable<HandbookTasks> {
    return this.units.getByUnitcode(code, false, false).pipe(
      timeout(LONGEST_WAIT),
      map(({ assessments = [], handbookYear }) => {
        const tasks = assessments.map(taskFrom);
        const complete = unitProgress(tasks).weights.round(6) === 100;
        return complete ? { tasks, handbookYear } : {};
      }),
      catchError(() => of({}))
    );
  }
}
