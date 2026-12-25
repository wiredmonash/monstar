import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StudentSaves } from '@features/saves/student-saves.service';
import { EMPTY_RECORD, GradeRecord } from './engine/grade-record';
import { GradeStore } from './grade.store';

const FIT2004 = {
  code: 'FIT2004',
  name: 'Algorithms',
  level: 2,
  creditPoints: 6,
};

describe('GradeStore', () => {
  const data = signal<GradeRecord | null>(null);
  let store: GradeStore;

  beforeEach(() => {
    data.set(null);
    const save = { data, set: (record: GradeRecord) => data.set(record) };
    TestBed.configureTestingModule({
      providers: [{ provide: StudentSaves, useValue: { open: () => save } }],
    });
    store = TestBed.inject(GradeStore);
  });

  it('is empty until something is saved', () => {
    expect(store.record()).toEqual(EMPTY_RECORD);
  });

  it('puts the newest unit first, with its own id', () => {
    const first = store.addUnit(FIT2004);
    const second = store.addUnit(FIT2004);
    expect(second).not.toBe(first);
    expect(data()!.units.map((unit) => unit.id)).toEqual([second, first]);
  });

  it('undoes a removal and a clear, but not past the next edit', () => {
    const id = store.addUnit(FIT2004);
    store.removeUnit(id);
    expect(store.record().units).toEqual([]);
    store.undo();
    expect(store.record().units.length).toBe(1);
    expect(store.canUndo()).toBeFalse();

    store.clear();
    expect(store.record()).toEqual(EMPTY_RECORD);
    expect(store.canUndo()).toBeTrue();
    store.addUnit(FIT2004);
    expect(store.canUndo()).toBeFalse();
  });

  it('never undoes into the marks of another account or device', () => {
    store.addUnit(FIT2004);
    store.clear();
    const theirs = { ...EMPTY_RECORD, targetWam: 91 };
    for (const now of [theirs, null]) {
      data.set(now);
      expect(store.canUndo()).toBeFalse();
      store.undo();
      expect(data()).toBe(now);
    }
  });
});
