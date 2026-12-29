import { computed, inject, Injectable, signal } from '@angular/core';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { EMPTY_RECORD, unitsNow } from './engine/grade-record';
import {
  GradeRecord,
  RecordTask,
  RecordUnit,
} from './engine/grade-record.types';
import { GRADES } from './grades-save.helper';
import { FoundUnit } from './unit-search/unit-search.types';

@Injectable({ providedIn: 'root' })
export class GradesService {
  readonly save = inject(AutoSaveService).open(GRADES);
  readonly record = computed(() => this.save.data() ?? EMPTY_RECORD);

  private readonly swap = signal<{
    old: GradeRecord;
    now: GradeRecord;
    what: string;
  } | null>(null);
  private readonly counted = new WeakSet<RecordUnit>();
  readonly undoable = computed(() => {
    const swap = this.swap();
    return swap?.now === this.record() ? swap : null;
  });

  update(change: Partial<GradeRecord>) {
    this.save.set({ ...this.record(), ...change });
  }

  addUnit(unit: FoundUnit) {
    const { units, laterUnits } = this.record();
    const id = crypto.randomUUID();
    const added: RecordUnit = {
      ...unit,
      id,
      tasks: [],
      mark: null,
      outcome: null,
      guess: null,
    };
    if (laterUnits > 0) this.counted.add(added);
    this.save.set(this.withUnits([added, ...units], added));
    return id;
  }

  updateUnit(unit: RecordUnit) {
    this.save.set(this.withUnit(unit));
  }

  removeUnit(unit: RecordUnit) {
    const rest = this.record().units.filter(({ id }) => id !== unit.id);
    this.replace(this.withUnits(rest, unit), `${unit.code} removed`);
  }

  removeTask(unit: RecordUnit, task: RecordTask) {
    const tasks = unit.tasks.filter(({ id }) => id !== task.id);
    this.replace(
      this.withUnit({ ...unit, tasks }),
      `${task.name || 'Assessment'} removed`
    );
  }

  private withUnit(unit: RecordUnit): GradeRecord {
    const { units } = this.record();
    const old = units.find(({ id }) => id === unit.id);
    if (old && this.counted.has(old)) this.counted.add(unit);
    return this.withUnits(
      units.map((other) => (other === old ? unit : other)),
      unit
    );
  }

  private withUnits(units: RecordUnit[], changed: RecordUnit): GradeRecord {
    const record = this.record();
    if (!this.counted.has(changed)) return { ...record, units };
    const left = unitsNow(record.units) + record.laterUnits;
    return {
      ...record,
      units,
      laterUnits: Math.min(48, Math.max(0, left - unitsNow(units))),
    };
  }

  replace(record: GradeRecord, what: string) {
    const old = this.record();
    this.save.set(record);
    this.swap.set({ old, now: record, what });
  }

  undo() {
    const swap = this.undoable();
    if (swap) this.save.set(swap.old);
  }

  clear() {
    this.replace({ ...EMPTY_RECORD }, 'All units removed');
  }
}
