import {
  ComponentFixture,
  fakeAsync,
  flush,
  TestBed,
  tick,
} from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { IUnit } from '@features/units/unit.schema';
import { MessageService } from 'primeng/api';
import { WriteReviewUnitComponent } from './write-review-unit.component';

describe('WriteReviewUnitComponent page-wide listeners', () => {
  let fixture: ComponentFixture<WriteReviewUnitComponent>;
  let component: WriteReviewUnitComponent;
  let submitted: jasmine.Spy;

  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    document.dispatchEvent(event);
    return event;
  };

  const paste = (text: string) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text', text);
    const event = new ClipboardEvent('paste', {
      clipboardData,
      cancelable: true,
    });
    document.dispatchEvent(event);
    return event;
  };

  // One press for each step, then one to submit
  const pressEnterThroughEveryStep = () => {
    for (let i = 0; i < component.stateList.length; i++) {
      press('Enter');
      tick(400); // The slide between two steps
    }
    flush();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WriteReviewUnitComponent, NoopAnimationsModule],
      providers: [MessageService],
    });
    fixture = TestBed.createComponent(WriteReviewUnitComponent);
    component = fixture.componentInstance;
    component.unit = { unitCode: 'fit1045' } as IUnit;
    submitted = spyOn(component.reviewSubmit, 'emit');
  });

  it('never submits a review while closed', fakeAsync(() => {
    pressEnterThroughEveryStep();

    expect(submitted).not.toHaveBeenCalled();
  }));

  it('leaves keys and pastes to the page while closed', fakeAsync(() => {
    expect(press('Enter').defaultPrevented).toBeFalse();
    expect(press('/').defaultPrevented).toBeFalse();
    expect(paste('a/b').defaultPrevented).toBeFalse();
    flush();
  }));

  it('walks to the end and submits once while open', fakeAsync(() => {
    component.openDialog();
    pressEnterThroughEveryStep();

    expect(submitted).toHaveBeenCalledTimes(1);
  }));

  it('still blocks special characters while open', fakeAsync(() => {
    component.openDialog();

    expect(press('/').defaultPrevented).toBeTrue();
    expect(paste('a/b').defaultPrevented).toBeTrue();
    flush();
  }));

  it('opens on the first step after closing in the middle of a slide', fakeAsync(() => {
    component.openDialog();
    press('Enter');
    component.onDialogHide();
    flush();

    component.openDialog();
    expect(component.stateIndex).toBe(0);
    flush();
  }));

  it('focuses the post button on the last step, and Enter posts once', fakeAsync(() => {
    component.openDialog();
    component.stateIndex = component.stateList.indexOf('submit') - 1;
    fixture.detectChanges();
    press('Enter');
    tick(300); // The slide between two steps
    fixture.detectChanges();
    tick(500); // The delay before the focus

    const button = document.activeElement as HTMLElement;
    expect(button.tagName).toBe('BUTTON');
    expect(button.textContent).toContain('Post');

    // Not cancelled, the browser would also click the button and post again
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    button.dispatchEvent(enter);
    flush();
    expect(enter.defaultPrevented).toBeTrue();
    expect(submitted).toHaveBeenCalledTimes(1);
  }));
});
