import { computed, inject, Injectable, signal } from '@angular/core';
import { AccountSyncService } from '@features/account-sync/account-sync.service';
import {
  EMPTY_RECORD,
  GradeRecord,
  RecordUnit,
  unitsNow,
} from './engine/grade-record';
import { GRADES } from './grades.save';

/** The student's grades, and the edits the page makes to them. */
@Injectable({ providedIn: 'root' })
export class GradeStore {
  /** Where they are kept, and whether that worked. */
  readonly save = inject(AccountSyncService).open(GRADES);
  readonly record = computed(() => this.save.data() ?? EMPTY_RECORD);

  private readonly swap = signal<{ old: GradeRecord; now: GradeRecord } | null>(
    null
  );
  /**
   * Units added since the page opened that "units left" had counted before, so
   * that number stays as typed while the student fills in the list. By object:
   * a unit from a backup or another device is never one of these.
   */
  private readonly counted = new WeakSet<RecordUnit>();
  /** Until the next edit, or until another device or account changes it. */
  readonly canUndo = computed(() => this.swap()?.now === this.record());

  update(change: Partial<GradeRecord>) {
    this.save.set({ ...this.record(), ...change });
  }

  addUnit(unit: Pick<RecordUnit, 'code' | 'name' | 'level' | 'creditPoints'>) {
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
    const { units } = this.record();
    const old = units.find(({ id }) => id === unit.id);
    if (old && this.counted.has(old)) this.counted.add(unit);
    this.save.set(
      this.withUnits(
        units.map((other) => (other === old ? unit : other)),
        unit
      )
    );
  }

  removeUnit(id: string) {
    const { units } = this.record();
    const rest = units.filter((unit) => unit.id !== id);
    this.replace(
      this.withUnits(
        rest,
        units.find((unit) => unit.id === id)
      )
    );
  }

  /** The record with these units, which differ from the old ones in `changed`. */
  private withUnits(units: RecordUnit[], changed?: RecordUnit): GradeRecord {
    const record = this.record();
    if (!changed || !this.counted.has(changed)) return { ...record, units };
    const left = unitsNow(record.units) + record.laterUnits;
    return {
      ...record,
      units,
      laterUnits: Math.max(0, left - unitsNow(units)),
    };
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
