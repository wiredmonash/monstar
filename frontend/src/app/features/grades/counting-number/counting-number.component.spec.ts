import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CountingNumberComponent } from './counting-number.component';

describe('CountingNumberComponent', () => {
  let fixture: ComponentFixture<CountingNumberComponent>;
  let page: HTMLElement;
  let frames: Map<number, FrameRequestCallback>;

  const set = (value: string | number) => {
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
  };
  const at = (time: number) => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((draw) => draw(time));
  };
  const moving = () =>
    Array.from(page.querySelectorAll('i'), (i) => i.dataset['char']).join('');

  beforeEach(() => {
    let last = 0;
    frames = new Map();
    spyOn(window, 'requestAnimationFrame').and.callFake((draw) => {
      frames.set(++last, draw);
      return last;
    });
    spyOn(window, 'cancelAnimationFrame').and.callFake((frame) => {
      frames.delete(frame);
    });
    spyOn(performance, 'now').and.returnValue(0);
    fixture = TestBed.createComponent(CountingNumberComponent);
    page = fixture.nativeElement;
    page.style.setProperty('--t', '1s');
    set('75.273');
  });

  it('counts to a new number, which the page has as text at once', () => {
    expect(moving()).toBe('');
    set('75.385');
    expect(page.textContent).toBe('75.385');
    expect(moving()).toBe('75.273');
    at(500);
    expect(moving()).toBe('75.371');
    expect(page.textContent).toBe('75.385');
    at(1000);
    expect(moving()).toBe('');
    expect(frames.size).toBe(0);
  });

  it('counts a first number up from zero where it should', () => {
    fixture = TestBed.createComponent(CountingNumberComponent);
    page = fixture.nativeElement;
    page.style.setProperty('--t', '1s');
    fixture.componentRef.setInput('fromZero', true);
    set('78.000');
    expect(moving()).toBe('0.000');
    at(500);
    expect(moving()).toBe('68.250');
    expect(page.textContent).toBe('78.000');
  });

  it('counts on from the number it shows when that changes again', () => {
    set('75.385');
    at(500);
    set('80.000');
    expect(moving()).toBe('75.371');
    expect(frames.size).toBe(1);
  });

  it('counts with as many decimals as the new number has', () => {
    set('9%');
    expect(moving()).toBe('75%');
    at(1000);
    set('10.5%');
    expect(moving()).toBe('9.0%');
  });

  it('holds the digits still that do not change', () => {
    const lefts = () =>
      Array.from(page.querySelectorAll('i'), (i) => {
        const { left } = i.getBoundingClientRect();
        return Math.round(left - page.getBoundingClientRect().left);
      });
    set('75.411');
    const before = lefts();
    at(300);
    expect(moving()).toBe('75.364');
    expect(lefts().slice(0, 4)).toEqual(before.slice(0, 4));
  });

  it('jumps while nothing should move, and where there was no number', () => {
    page.style.setProperty('--t', '0s');
    set('80.000');
    expect(moving()).toBe('');
    page.style.setProperty('--t', '1s');
    set('–');
    set('75.000');
    expect(moving()).toBe('');
    expect(page.textContent).toBe('75.000');
  });
});
