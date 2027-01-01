import { agoText, dayText, longSpan, shortSpan } from './time-texts';

describe('texts about time', () => {
  it('says am and pm once where once is enough', () => {
    const say = (from: number, to: number) => [
      shortSpan([from * 60, to * 60]),
      longSpan([from * 60, to * 60]),
    ];
    expect(say(12, 14)).toEqual(['12–2', '12 to 2 pm']);
    expect(say(9, 11)).toEqual(['9–11', '9 to 11 am']);
    expect(say(10, 14)).toEqual(['10–2', '10 am to 2 pm']);
    expect(say(11.5, 12)).toEqual(['11:30–12', '11:30 am to 12 pm']);
  });

  it('names a day by how near it is', () => {
    const say = (date: string) => dayText(date, '2027-03-31');
    expect(say('2027-03-31')).toBe('Today');
    expect(say('2027-04-01')).toBe('Tomorrow');
    expect(say('2027-04-02')).toBe('Fri');
    expect(say('2027-04-12')).toBe('Mon 12 Apr');
  });

  it('says when something was last checked', () => {
    const say = (date: string) => agoText(date, '2027-04-05');
    expect(say('2027-04-05')).toBe('today');
    expect(say('2027-04-04')).toBe('yesterday');
    expect(say('2027-03-30')).toBe('6 days ago');
  });
});
