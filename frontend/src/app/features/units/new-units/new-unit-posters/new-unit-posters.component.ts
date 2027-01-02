import { UpperCasePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DividerModule } from 'primeng/divider';
import { postersOf } from '../engine/posters';
import { FacultyArtComponent } from '../faculty-art/faculty-art.component';
import { NewUnitsService } from '../new-units.service';

@Component({
  selector: 'app-new-unit-posters',
  standalone: true,
  imports: [DividerModule, FacultyArtComponent, RouterLink, UpperCasePipe],
  templateUrl: './new-unit-posters.component.html',
  styleUrl: './new-unit-posters.component.scss',
})
export class NewUnitPostersComponent {
  protected readonly service = inject(NewUnitsService);
  protected readonly posters = computed(() =>
    postersOf(this.service.units() ?? [])
  );

  constructor() {
    this.service.load();
  }
}
