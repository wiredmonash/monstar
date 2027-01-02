import { Component, input } from '@angular/core';
import { Perk } from '../perks.types';

@Component({
  selector: 'app-packet',
  standalone: true,
  templateUrl: './packet.component.html',
  styleUrl: './packet.component.scss',
})
export class PacketComponent {
  readonly perk = input.required<Perk>();
}
