import { UpperCasePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Ticket } from '../new-units.types';

@Component({
  selector: 'app-take-two-boards',
  standalone: true,
  imports: [RouterLink, UpperCasePipe],
  templateUrl: './take-two-boards.component.html',
  styleUrl: './take-two-boards.component.scss',
})
export class TakeTwoBoardsComponent {
  readonly boards = input.required<Ticket[]>();
}
