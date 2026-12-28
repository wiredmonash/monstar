import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NumberBoxComponent } from './number-box.component';

describe('NumberBoxComponent', () => {
  let fixture: ComponentFixture<NumberBoxComponent>;
  let box: HTMLInputElement;
  let saved: (number | null)[];

  const slip = () =>
    fixture.nativeElement.querySelector('small')?.textContent ?? null;
  const set = (name: string, value: unknown) => {
    fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };
  const type = (text: string) => {
    box.value = text;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const leave = () => {
    box.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(NumberBoxComponent);
    saved = [];
    fixture.componentInstance.changed.subscribe((value) => {
      saved.push(value);
      fixture.componentRef.setInput('value', value);
    });
    fixture.componentRef.setInput('label', 'Mark');
    set('value', null);
    box = fixture.nativeElement.querySelector('input');
  });

  it('saves while the student types', () => {
    type('8');
    type('83');
    expect(saved).toEqual([8, 83]);
  });

  it('takes only digits and one decimal point', () => {
    const typed = ['8e5', '-5', '8,5', '8.5.2', '75%', 'abc'];
    const shown = typed.map((text) => {
      type(text);
      return box.value;
    });
    expect(shown).toEqual(['85', '5', '8.5', '8.52', '75', '']);
    expect(saved).toEqual([85, 5, 8.5, 8.52, 75, null]);
  });

  it('keeps the cursor in its place when it drops a letter', () => {
    type('85');
    box.focus();
    box.setSelectionRange(1, 1);
    document.execCommand('insertText', false, 'a');
    expect(box.value).toBe('85');
    expect(box.selectionStart).toBe(1);
  });

  it('rounds a whole number only once the student leaves the box', () => {
    set('whole', true);
    type('69.5');
    expect(saved).toEqual([70]);
    expect(box.value).toBe('69.5');
    leave();
    expect(box.value).toBe('70');
  });

  it('keeps a number that is too high, says so, and counts nothing', () => {
    set('max', 20);
    type('8');
    type('85');
    leave();
    expect(box.value).toBe('85');
    expect(slip()).toBe('The maximum is 20');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.getAttribute('aria-describedby')).toBe(
      fixture.nativeElement.querySelector('small').id
    );
    expect(saved).toEqual([8, null]);

    expect(fixture.componentInstance.typed(80)).toBeNull();
    expect(fixture.componentInstance.typed(100)).toBe(85);
  });

  for (const order of [
    ['value', 'max'],
    ['max', 'value'],
  ])
    it(`keeps a mark that a lower maximum rules out, ${order[0]} first`, () => {
      type('85');
      const now: Record<string, unknown> = { value: null, max: 50 };
      for (const name of order) fixture.componentRef.setInput(name, now[name]);
      fixture.detectChanges();
      fixture.detectChanges();
      expect(box.value).toBe('85');
      expect(slip()).toBe('The maximum is 50');
    });

  it('empties when its number is taken away somewhere else', () => {
    type('85');
    set('value', null);
    expect(box.value).toBe('');
    expect(slip()).toBeNull();
  });

  it('drops a slip when the number belongs to something else now', () => {
    set('max', 20);
    type('85');
    set('max', 100);
    expect(box.value).toBe('');
    expect(slip()).toBeNull();
    expect(saved).toEqual([]);
  });

  it('waits with "too low", which every long number is at first', () => {
    set('min', 12);
    type('2');
    expect(slip()).toBeNull();
    leave();
    expect(slip()).toBe('The minimum is 12');
    expect(saved).toEqual([]);
  });

  it('brings the old number back when a box that needs one is emptied', () => {
    set('value', 75);
    set('required', true);
    type('');
    expect(saved).toEqual([]);
    expect(box.value).toBe('');
    leave();
    expect(box.value).toBe('75');
  });

  it('can wait until the student leaves the box', () => {
    set('value', 100);
    set('late', true);
    type('2');
    expect(saved).toEqual([]);
    type('20');
    leave();
    expect(saved).toEqual([20]);
  });

  it('can wait with low numbers only', () => {
    set('value', 100);
    set('lateBelow', 30);
    type('4');
    expect(saved).toEqual([]);
    type('40');
    expect(saved).toEqual([40]);
    type('4');
    leave();
    expect(saved).toEqual([40, 4]);
  });

  it('selects its number on the tap that enters it, not on later ones', () => {
    set('value', 100);
    box.focus();
    const select = spyOn(box, 'select').and.callThrough();
    box.click();
    expect(select).toHaveBeenCalledTimes(1);
    document.execCommand('insertText', false, '20');
    expect(saved).toEqual([20]);
    box.click();
    expect(select).toHaveBeenCalledTimes(1);
  });

  it('shows a number that changed somewhere else', () => {
    set('max', 20);
    type('85');
    set('value', 15);
    expect(box.value).toBe('15');
    expect(slip()).toBeNull();
  });
});
