import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { SeoService } from '@shared/seo.service';
import { PacketComponent } from './packet/packet.component';
import { LAST_CHECKED, PERKS } from './perks';
import { META_PERKS } from './perks.seo';
import { Perk } from './perks.types';

const COLUMNS = 7;

@Component({
  selector: 'app-perks',
  standalone: true,
  imports: [DatePipe, PacketComponent],
  templateUrl: './perks.component.html',
  styleUrl: './perks.component.scss',
})
export class PerksComponent {
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly lastChecked = LAST_CHECKED;
  protected readonly keys = ['All', 'Free', 'Cheaper', 'Cash'];
  protected readonly key = signal('All');
  protected readonly picked = signal<Perk | undefined>(undefined);
  protected readonly column = signal(0);
  protected readonly stock = computed(() =>
    PERKS.filter(({ kind }) => this.key() === 'All' || this.key() === kind)
  );

  constructor() {
    const seo = inject(SeoService);
    seo.set(META_PERKS.title, META_PERKS.tags, META_PERKS.url);
    inject(DestroyRef).onDestroy(() => seo.clear());
  }

  protected pick(perk: Perk) {
    this.picked.set(perk);
    this.column.set(this.stock().indexOf(perk) % COLUMNS);
  }

  protected pickAny() {
    const others = this.stock().filter((perk) => perk !== this.picked());
    this.pick(others[Math.floor(Math.random() * others.length)]);
  }

  protected putBack() {
    this.page.nativeElement
      .querySelector<HTMLElement>('.glass [aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    this.picked.set(undefined);
  }
}
