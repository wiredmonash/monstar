import { Component, output } from '@angular/core';
import { UnitSearchComponent } from '../unit-search/unit-search.component';
import { FoundUnit } from '../unit-search/unit-search.types';

@Component({
  selector: 'app-start-card',
  standalone: true,
  imports: [UnitSearchComponent],
  templateUrl: './start-card.component.html',
  styleUrl: './start-card.component.scss',
})
export class StartCardComponent {
  readonly picked = output<FoundUnit>();
}
