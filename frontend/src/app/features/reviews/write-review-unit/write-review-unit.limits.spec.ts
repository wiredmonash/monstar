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
import { emptyReview } from '../review.schema';
import { WriteReviewUnitComponent } from './write-review-unit.component';

describe('WriteReviewUnitComponent length limits', () => {
  let fixture: ComponentFixture<WriteReviewUnitComponent>;
  let component: WriteReviewUnitComponent;

  // The dialog is appended to the body, outside the fixture. Start from this
  // component's own input, because another spec can leave a dialog behind there.
  const field = (): HTMLInputElement | HTMLTextAreaElement =>
    (component.titleInput ?? component.descriptionInput)!.nativeElement;
  const inDialog = (selector: string) =>
    field().closest('.p-dialog')!.querySelector(selector)?.textContent?.trim();
  const count = () => inDialog('#reviewTextCount');
  const status = () => inDialog('.dialog-content [role="status"]');

  const render = () => {
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
  };

  const openAt = (step: string, text: string) => {
    fixture.componentRef.setInput('review', {
      ...emptyReview(),
      [step]: text,
    });
    component.openDialog();
    component.stateIndex = component.stateList.indexOf(step);
    render();
  };

  const type = (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    render();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WriteReviewUnitComponent, NoopAnimationsModule],
      providers: [MessageService],
    });
    fixture = TestBed.createComponent(WriteReviewUnitComponent);
    component = fixture.componentInstance;
    component.unit = { unitCode: 'fit1045' } as IUnit;
  });

  for (const [step, limit] of [
    ['title', 120],
    ['description', 5000],
  ] as const) {
    it(`stops the ${step} at ${limit} characters`, fakeAsync(() => {
      openAt(step, 'a');

      expect(field().maxLength).toBe(limit);
      flush();
    }));

    it(`counts the ${step} only near the limit`, fakeAsync(() => {
      openAt(step, 'a');
      expect(field().getAttribute('aria-describedby')).toBe('reviewTextCount');
      expect(count()).toBe('');

      type('a'.repeat(limit * 0.9));
      expect(count()).toBe(`${limit * 0.9} / ${limit}`);
      expect(status()).toBe('');

      type('a'.repeat(limit));
      expect(count()).toBe(`${limit} / ${limit}`);
      expect(status()).toBe('Limit reached');
      flush();
    }));
  }
});
