import {
  AfterViewInit,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-grade-stairs',
  standalone: true,
  imports: [ButtonModule, RouterLink],
  templateUrl: './grade-stairs.component.html',
  styleUrl: './grade-stairs.component.scss',
})
export class GradeStairsComponent implements AfterViewInit, OnDestroy {
  protected readonly user = toSignal(inject(UserService).currentUser$);
  protected readonly inView = signal(false);

  private readonly stairs = viewChild.required<ElementRef<Element>>('stairs');
  private readonly observer = new IntersectionObserver(
    (changes) => {
      if (!changes.some((change) => change.isIntersecting)) return;
      this.inView.set(true);
      this.observer.disconnect();
    },
    { rootMargin: '0px 0px -25% 0px' }
  );

  ngAfterViewInit() {
    this.observer.observe(this.stairs().nativeElement);
  }

  ngOnDestroy() {
    this.observer.disconnect();
  }
}
