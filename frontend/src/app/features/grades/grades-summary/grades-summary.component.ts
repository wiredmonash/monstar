import { DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { gpa, wam } from '../engine/grade-math';
import { splitUnits } from '../engine/grade-record';
import { GradeStore } from '../grade.store';

/** The student's WAM and GPA, for their own profile only. */
@Component({
  selector: 'app-grades-summary',
  standalone: true,
  imports: [DecimalPipe, RouterLink],
  template: `
    <a routerLink="/grades">
      <i class="pi pi-calculator" aria-hidden="true"></i>
      @if (toCheck()) {
        <span>This browser had marks saved. <u>Are they yours?</u></span>
      } @else if (wam() !== null) {
        <span
          >WAM <b>{{ wam() | number: '1.3-3' }}</b></span
        >
        <span
          >{{ malaysia() ? 'CGPA' : 'GPA' }}
          <b>{{ gpa() | number: '1.3-3' }}</b></span
        >
        <small
          ><i class="pi pi-lock" aria-hidden="true"></i> Only you can see
          this</small
        >
      } @else {
        <span>Grade Calculator</span>
      }
    </a>
  `,
  styleUrl: './grades-summary.component.scss',
})
export class GradesSummaryComponent {
  private readonly store = inject(GradeStore);
  private readonly record = this.store.record;
  private readonly done = computed(() => splitUnits(this.record().units).done);

  /** Marks that just came from this browser could be someone else's. */
  protected readonly toCheck = this.store.save.moved;
  protected readonly malaysia = computed(() => this.record().malaysia);
  protected readonly wam = computed(() => wam(this.done()));
  protected readonly gpa = computed(() =>
    gpa(this.done(), this.malaysia() ? 'cgpa' : 'gpa')
  );
}
