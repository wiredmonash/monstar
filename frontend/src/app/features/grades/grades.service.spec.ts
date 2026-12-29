import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { EMPTY_RECORD } from './engine/grade-record';
import { GradeRecord } from './engine/grade-record.types';
import { GradesService } from './grades.service';

const FIT2004 = {
  code: 'FIT2004',
  name: 'Algorithms',
  level: 2,
  creditPoints: 6,
};

describe('GradesService', () => {
  const data = signal<GradeRecord | null>(null);
  let store: GradesService;

  beforeEach(() => {
    data.set(null);
    const save = { data, set: (record: GradeRecord) => data.set(record) };
    TestBed.configureTestingModule({
      providers: [{ provide: AutoSaveService, useValue: { open: () => save } }],
    });
    store = TestBed.inject(GradesService);
  });

  const unitOf = (id: string) => {
    const found = store.record().units.find((unit) => unit.id === id);
    if (!found) throw new Error(`No unit ${id}`);
    return found;
  };

  it('is empty until something is saved', () => {
    expect(store.record()).toEqual(EMPTY_RECORD);
  });

  it('puts the newest unit first, with its own id', () => {
    const first = store.addUnit(FIT2004);
    const second = store.addUnit(FIT2004);
    expect(second).not.toBe(first);
    expect(data()?.units.map((unit) => unit.id)).toEqual([second, first]);
  });

  it('undoes a removal and a clear, but not past the next edit', () => {
    const id = store.addUnit(FIT2004);
    store.removeUnit(unitOf(id));
    expect(store.record().units).toEqual([]);
    expect(store.undoable()?.what).toBe('FIT2004 removed');
    store.undo();
    expect(store.record().units.length).toBe(1);
    expect(store.undoable()).toBeNull();

    store.clear();
    expect(store.record()).toEqual(EMPTY_RECORD);
    expect(store.undoable()?.what).toBe('All units removed');
    store.addUnit(FIT2004);
    expect(store.undoable()).toBeNull();
  });

  describe('units left', () => {
    const left = () =>
      store.record().laterUnits +
      store.record().units.filter(({ mark }) => mark === null).length;
    const setMark = (id: string, mark: number | null) => {
      store.updateUnit({ ...unitOf(id), mark });
    };

    it('stays as typed while the student fills in the list', () => {
      store.update({ laterUnits: 8 });
      const [old] = [1, 2, 3, 4].map(() => store.addUnit(FIT2004));
      expect(left()).toBe(8);
      expect(store.record().laterUnits).toBe(4);
      for (const mark of [8, 81, null, 7, 75]) {
        setMark(old, mark);
        expect(left()).toBe(8);
      }
    });

    it('goes down when a unit from an earlier visit is finished', () => {
      store.addUnit(FIT2004);
      const [unit] = store.record().units;
      data.set({ ...EMPTY_RECORD, units: [{ ...unit }], laterUnits: 4 });
      setMark(unit.id, 80);
      expect(left()).toBe(4);
    });

    it('grows once more units are being taken than it says', () => {
      store.update({ laterUnits: 1 });
      const ids = [1, 2, 3].map(() => store.addUnit(FIT2004));
      expect(left()).toBe(3);
      for (const id of ids) setMark(id, 80);
      expect(left()).toBe(1);
    });

    it('stays within what the server takes when a unit is removed', () => {
      store.update({ laterUnits: 48 });
      const id = store.addUnit(FIT2004);
      store.update({ laterUnits: 48 });
      store.removeUnit(unitOf(id));
      expect(left()).toBe(48);
    });

    it('is what it was after a unit is removed, and after an undo', () => {
      store.update({ laterUnits: 8 });
      const id = store.addUnit(FIT2004);
      store.removeUnit(unitOf(id));
      expect(left()).toBe(8);
      store.undo();
      expect(left()).toBe(8);
      setMark(id, 80);
      expect(left()).toBe(8);
    });
  });

  it('never undoes into the marks of another account or device', () => {
    store.addUnit(FIT2004);
    store.clear();
    const theirs = { ...EMPTY_RECORD, targetWam: 91 };
    for (const now of [theirs, null]) {
      data.set(now);
      expect(store.undoable()).toBeNull();
      store.undo();
      expect(data()).toBe(now);
    }
  });
});
