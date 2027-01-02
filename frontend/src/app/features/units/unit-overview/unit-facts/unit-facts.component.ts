import { LowerCasePipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ViewportService } from '@shared/viewport.service';
import { factsOf, tasksOf } from '../../engine/unit-facts';
import { IUnitDeeplyPopulated } from '../../unit.schema';

@Component({
  selector: 'app-unit-facts',
  standalone: true,
  imports: [LowerCasePipe, RouterLink],
  templateUrl: './unit-facts.component.html',
  styleUrl: './unit-facts.component.scss',
})
export class UnitFactsComponent {
  private readonly viewport = inject(ViewportService).type;

  readonly unit = input.required<IUnitDeeplyPopulated>();

  protected readonly tasks = computed(() => tasksOf(this.unit()));
  protected readonly facts = computed(() => factsOf(this.unit()));
  protected readonly isPhone = computed(() =>
    ['mobile', 'tablet'].includes(this.viewport())
  );
}
