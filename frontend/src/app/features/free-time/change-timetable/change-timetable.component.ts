import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AddTimetableComponent } from '../add-timetable/add-timetable.component';
import { FreeTimeService } from '../free-time.service';

@Component({
  selector: 'app-change-timetable',
  standalone: true,
  imports: [AddTimetableComponent],
  template: `
    @if (store.save.ready()) {
      <app-add-timetable action="Save" (done)="goBack()" />
    }
  `,
})
export class ChangeTimetableComponent {
  protected readonly store = inject(FreeTimeService);
  private readonly router = inject(Router);

  protected goBack() {
    void this.router.navigateByUrl('/free-time');
  }
}
