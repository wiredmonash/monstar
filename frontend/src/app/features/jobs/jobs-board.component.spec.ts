import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { JobsBoardComponent } from './jobs-board.component';

describe('JobsBoardComponent', () => {
  it('returns to the same place in the list after closing a job on a phone', () => {
    spyOnProperty(window, 'innerWidth').and.returnValue(390);
    const scrollY = spyOnProperty(window, 'scrollY').and.returnValue(900);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    const fixture = TestBed.createComponent(JobsBoardComponent);
    fixture.autoDetectChanges();
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne((req) => req.url.endsWith('/jobs'))
      .flush([{ notionId: 'j1', Status: 'OPEN', Organisation: 'Org' }]);
    http.expectOne((req) => req.url.endsWith('/jobs/logos')).flush([]);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    document.body.append(page);
    page.querySelector<HTMLElement>('.job-card-title')!.click();
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    expect(document.activeElement?.className).toBe('detail-title');
    scrollY.and.returnValue(0);

    let listIsBack = false;
    const scrollTo = spyOn(window, 'scrollTo').and.callFake(() => {
      listIsBack = !!page.querySelector('.job-card');
    });
    page.querySelector<HTMLElement>('.mobile-close-btn')!.click();
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();

    expect(scrollTo.calls.allArgs() as unknown[]).toEqual([
      [{ top: 900, behavior: 'instant' }],
    ]);
    expect(listIsBack).toBeTrue();
    expect(document.activeElement?.className).toBe('job-card-title');
    page.remove();
  });
});
