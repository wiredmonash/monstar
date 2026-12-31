import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { GradesService } from '../grades.service';
import { NumberBoxComponent } from './number-box.component';

describe('NumberBoxComponent', () => {
  let fixture: ComponentFixture<NumberBoxComponent>;
  let box: HTMLInputElement;
  let saved: (number | null)[];
  let save: jasmine.SpyObj<GradesService['save']>;

  const slip = () => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('small')?.textContent ?? null;
  };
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
    box.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    save = jasmine.createSpyObj<GradesService['save']>(['flush', 'sendNow']);
    TestBed.configureTestingModule({
      providers: [{ provide: GradesService, useValue: { save } }],
    });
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

  it('saves while the student types, once no more digits fit', () => {
    type('8');
    expect(saved).toEqual([]);
    type('83');
    expect(saved).toEqual([83]);
    type('8.');
    expect(saved).toEqual([83, 8]);
    type('0');
    expect(saved).toEqual([83, 8, 0]);
  });

  it('waits a moment for the next digit', fakeAsync(() => {
    type('8');
    tick(300);
    type('');
    tick(300);
    expect(saved).toEqual([]);
    type('10');
    tick(300);
    expect(saved).toEqual([]);
    tick(50);
    expect(saved).toEqual([10]);
    type('');
    tick(350);
    expect(saved).toEqual([10, null]);
    type('7');
    leave();
    expect(saved).toEqual([10, null, 7]);
    tick(350);
    expect(saved).toEqual([10, null, 7]);
  }));

  it('sends a number at once when it is finished', fakeAsync(() => {
    type('8');
    expect(save.flush).not.toHaveBeenCalled();
    type('83');
    expect(save.flush).toHaveBeenCalledTimes(1);
    type('7');
    tick(350);
    expect(saved).toEqual([83, 7]);
    expect(save.flush).toHaveBeenCalledTimes(1);
    expect(save.sendNow).not.toHaveBeenCalled();
    leave();
    expect(save.sendNow).toHaveBeenCalledTimes(1);
    tick(350);
  }));

  it('stops waiting when the next digit does not fit', fakeAsync(() => {
    set('max', 20);
    type('2');
    expect(saved).toEqual([]);
    type('21');
    expect(box.value).toBe('2');
    expect(saved).toEqual([2]);
    expect(slip()).toBe('At most 20');
    tick(3000);
  }));

  it('takes only digits and one decimal point', () => {
    const typed = ['8e5', '-5', '8,5', '8.5.2', '75%', 'abc'];
    const shown = typed.map((text) => {
      type(text);
      const { value } = box;
      leave();
      return value;
    });
    expect(shown).toEqual(['85', '5', '8.5', '8.52', '75', '']);
    expect(saved).toEqual([85, 5, 8.5, 8.52, 75, null]);
  });

  it('keeps the cursor in its place when it refuses a letter or a digit', () => {
    type('85');
    box.focus();
    for (const refused of ['a', '9']) {
      box.setSelectionRange(1, 1);
      document.execCommand('insertText', false, refused);
      expect(box.value).toBe('85');
      expect(box.selectionStart).toBe(1);
    }
  });

  it('rounds a whole number only once the student leaves the box', () => {
    set('whole', true);
    type('69.5');
    expect(saved).toEqual([70]);
    expect(box.value).toBe('69.5');
    leave();
    expect(box.value).toBe('70');
  });

  it('refuses a digit that makes the number too high, and says why', fakeAsync(() => {
    set('max', 20);
    const shake = spyOn(box, 'animate');
    type('8');
    expect(slip()).toBeNull();
    type('85');
    type('86');
    expect(box.value).toBe('8');
    expect(shake).toHaveBeenCalledTimes(2);
    expect(slip()).toBe('At most 20');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.getAttribute('aria-describedby')).toBe(
      fixture.nativeElement.querySelector('small').id
    );
    type('8.5');
    expect(slip()).toBeNull();
    expect(saved).toEqual([8, 8.5]);
  }));

  it('can say why a number is too high in other words', fakeAsync(() => {
    set('max', 35);
    set('maxNote', 'Only 35% left');
    type('36');
    expect(slip()).toBe('Only 35% left');
    tick(3000);
  }));

  it('says nothing about a number that was too high before the visit', () => {
    set('value', 40);
    set('max', 20);
    box.focus();
    leave();
    expect(slip()).toBeNull();
    expect(box.value).toBe('40');
    expect(saved).toEqual([]);
  });

  it('says "too low" once the student stops typing, then goes back', fakeAsync(() => {
    set('value', 40);
    set('min', 24);
    type('3');
    tick(900);
    expect(slip()).toBeNull();
    type('30');
    tick(9000);
    expect(slip()).toBeNull();
    expect(saved).toEqual([30]);

    type('12');
    tick(1000);
    expect(slip()).toBe('At least 24');
    tick(9000);
    expect(slip()).toBe('At least 24');
    expect(box.value).toBe('12');
    leave();
    expect(box.value).toBe('30');
    expect(slip()).toBe('At least 24');
    tick(3000);
    expect(slip()).toBeNull();
    expect(saved).toEqual([30]);
  }));

  it('goes back at once when the student leaves a number that is too low', fakeAsync(() => {
    set('min', 12);
    type('2');
    leave();
    expect(box.value).toBe('');
    expect(slip()).toBe('At least 12');
    box.focus();
    expect(slip()).toBe('At least 12');
    tick(3000);
    expect(slip()).toBeNull();
    expect(saved).toEqual([]);
  }));

  it('empties when its number is taken away somewhere else', () => {
    type('85');
    set('value', null);
    expect(box.value).toBe('');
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

  it('can wait until the student leaves the box or presses Enter', () => {
    set('value', 100);
    set('late', true);
    type('2');
    expect(saved).toEqual([]);
    type('20');
    leave();
    expect(saved).toEqual([20]);
    type('30');
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(saved).toEqual([20, 30]);
  });

  it('keeps a typed number when the student closes the page or goes back', () => {
    set('late', true);
    type('7');
    window.dispatchEvent(new Event('pagehide'));
    expect(saved).toEqual([7]);
    type('75');
    window.dispatchEvent(new Event('popstate'));
    expect(saved).toEqual([7, 75]);
  });

  it('keeps a full number, and the cursor, when the page is hidden', () => {
    set('late', true);
    box.focus();
    for (const text of ['7', '75']) {
      type(text);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(box.value).toBe(text);
      expect(document.activeElement).toBe(box);
    }
    expect(saved).toEqual([75]);
  });

  it('keeps no number that is too low when the student leaves the page', fakeAsync(() => {
    set('min', 24);
    type('12');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('popstate'));
    expect(saved).toEqual([]);
    tick(4000);
  }));

  it('keeps Enter to itself while it says why it refused a number', fakeAsync(() => {
    set('max', 10);
    const passed = jasmine.createSpy();
    fixture.nativeElement.addEventListener('keydown', passed);
    const enter = () =>
      box.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
    type('12');
    enter();
    expect(slip()).toBe('At most 10');
    expect(passed).not.toHaveBeenCalled();
    type('7');
    enter();
    expect(passed).toHaveBeenCalledTimes(1);
    tick(3000);
  }));

  it('selects its number on the tap that enters it, not on later ones', () => {
    set('value', 100);
    const letGo = () =>
      box.dispatchEvent(new MouseEvent('mouseup', { cancelable: true }));
    box.focus();
    const select = spyOn(box, 'select').and.callThrough();
    expect(letGo()).toBeFalse();
    box.click();
    expect(select).toHaveBeenCalledTimes(1);
    expect(letGo()).toBeTrue();
    document.execCommand('insertText', false, '20');
    expect(saved).toEqual([20]);
    box.click();
    expect(select).toHaveBeenCalledTimes(1);
  });

  it('shows a number that changed somewhere else', () => {
    type('85');
    set('value', 15);
    expect(box.value).toBe('15');
  });
});
