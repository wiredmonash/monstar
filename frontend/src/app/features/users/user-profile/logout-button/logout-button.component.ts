import { Component, input } from '@angular/core';

@Component({
  selector: 'app-logout-button',
  standalone: true,
  imports: [],
  templateUrl: './logout-button.component.html',
  styleUrl: './logout-button.component.scss',
  host: { 'aria-live': 'polite' },
})
export class LogoutButtonComponent {
  readonly step = input<string | null>(null);
}
