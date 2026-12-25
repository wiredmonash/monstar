import { computed, inject, Injectable, signal } from '@angular/core';
import { StudentSaves } from '@features/saves/student-saves.service';
import {
  EMPTY_RECORD,
  GradeRecord,
  nextId,
  RecordUnit,
} from './engine/grade-record';
import { GRADES } from './grades.save';

/** The student's grades, and the edits the page makes to them. */
@Injectable({ providedIn: 'root' })
export class GradeStore {
  /** Where they are kept, and whether that worked. */
  readonly save = inject(StudentSaves).open(GRADES);
  readonly record = computed(() => this.save.data() ?? EMPTY_RECORD);

  private readonly swap = signal<{ old: GradeRecord; now: GradeRecord } | null>(
    null
  );
  /** Until the next edit, or until another device or account changes it. */
  readonly canUndo = computed(() => this.swap()?.now === this.record());

  update(change: Partial<GradeRecord>) {
    this.save.set({ ...this.record(), ...change });
  }

  addUnit(unit: Pick<RecordUnit, 'code' | 'name' | 'level' | 'creditPoints'>) {
    const { units } = this.record();
    const id = nextId(units);
    const added: RecordUnit = {
      ...unit,
      id,
      tasks: [],
      mark: null,
      outcome: null,
      guess: null,
    };
    this.update({ units: [added, ...units] });
    return id;
  }

  updateUnit(unit: RecordUnit) {
    this.update({
      units: this.record().units.map((old) =>
        old.id === unit.id ? unit : old
      ),
    });
  }

  removeUnit(id: number) {
    this.replace({
      ...this.record(),
      units: this.record().units.filter((unit) => unit.id !== id),
    });
  }

  /** Swaps the whole record. `undo` brings the old one back. */
  replace(record: GradeRecord) {
    const old = this.record();
    this.save.set(record);
    this.swap.set({ old, now: record });
  }

  undo() {
    const swap = this.swap();
    if (swap && this.canUndo()) this.save.set(swap.old);
  }

  clear() {
    this.replace({ ...EMPTY_RECORD });
  }
}
