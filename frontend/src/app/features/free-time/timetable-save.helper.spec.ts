import { Timetable } from './engine/free-time.types';
import { EMPTY_TIMETABLE } from './engine/timetable';
import { TIMETABLE } from './timetable-save.helper';

const base: Timetable = {
  ...EMPTY_TIMETABLE,
  name: 'Mia',
  link: 'old link',
  skipped: ['lecture'],
  hours: ['1-9', '1-10'],
  groups: [{ id: 'lunch', key: 'a' }],
};

describe('the timetable saved on two devices', () => {
  const merge = (mine: Partial<Timetable>, theirs: Partial<Timetable>) =>
    TIMETABLE.merge(base, { ...base, ...mine }, { ...base, ...theirs });

  it('keeps what each device added or took away, and never asks', () => {
    const { data, clashes } = merge(
      {
        link: 'new link',
        skipped: [],
        hours: ['1-9', '1-10', '5-9'],
        groups: [...base.groups, { id: 'team', key: 'b' }],
      },
      {
        name: 'Mia T',
        hours: ['1-10', '2-9'],
        groups: [{ id: 'club', key: 'c' }],
      }
    );
    expect(clashes).toEqual([]);
    expect(data).toEqual({
      ...base,
      name: 'Mia T',
      link: 'new link',
      skipped: [],
      hours: ['1-10', '5-9', '2-9'],
      groups: [
        { id: 'team', key: 'b' },
        { id: 'club', key: 'c' },
      ],
    });
  });

  it('takes this device when both changed the same thing', () => {
    const { data } = merge({ name: 'Mimi' }, { name: 'Mia T' });
    expect(data.name).toBe('Mimi');
  });

  it('keeps both on a new account', () => {
    const { data } = TIMETABLE.merge(
      null,
      { ...EMPTY_TIMETABLE, hours: ['1-9'] },
      { ...EMPTY_TIMETABLE, name: 'Mia', hours: ['2-9'] }
    );
    expect(data).toEqual({
      ...EMPTY_TIMETABLE,
      name: 'Mia',
      hours: ['1-9', '2-9'],
    });
  });
});
