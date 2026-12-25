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
    page.querySelector<HTMLElement>('.job-card')!.click();
    fixture.detectChanges();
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
  });
  it('lists the jobs with the picked status and role type', async () => {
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
    const job = (notionId: string, Status: string, role: string) => ({
      notionId,
      Status,
      Organisation: `${Status} ${role}`,
      'Role Type': [role],
    });
    http
      .expectOne((req) => req.url.endsWith('/jobs'))
      .flush([
        job('j1', 'OPEN', 'Graduate'),
        job('j2', 'CLOSED', 'Internship'),
        job('j3', 'OPEN', 'Internship'),
      ]);
    http.expectOne((req) => req.url.endsWith('/jobs/logos')).flush([]);
    await fixture.whenStable();

    const page: HTMLElement = fixture.nativeElement;
    const pick = async (label: string, name: string) => {
      page
        .querySelector<HTMLElement>(`app-dropdown[label="${label}"] button`)!
        .click();
      await fixture.whenStable();
      Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
        .find((option) => option.textContent!.trim() === name)!
        .click();
      await fixture.whenStable();
    };
    const listed = () =>
      Array.from(page.querySelectorAll('.job-card-title')).map((title) =>
        title.textContent!.trim()
      );

    await pick('Status', 'Open');
    expect(listed()).toEqual(['OPEN Graduate', 'OPEN Internship']);
    await pick('Role type', 'Internship');
    expect(listed()).toEqual(['OPEN Internship']);
    await pick('Status', 'All Statuses');
    expect(listed()).toEqual(['OPEN Internship', 'CLOSED Internship']);
  });
});
