import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { AddTimetableComponent } from '../add-timetable/add-timetable.component';
import { LONGEST_NAME } from '../engine/timetable';
import { FreeTimeHeroComponent } from '../free-time-hero/free-time-hero.component';
import { FreeTimeService } from '../free-time.service';
import { Group, Tone } from '../free-time.types';
import { answerOf, listText, whenText } from '../group-answer.helper';
import { MyWeekComponent } from '../my-week/my-week.component';

const ORDER: Tone[] = ['now', 'next', 'most', 'none'];

@Component({
  selector: 'app-my-groups',
  standalone: true,
  imports: [
    AddTimetableComponent,
    FreeTimeHeroComponent,
    MyWeekComponent,
    NgTemplateOutlet,
    RouterLink,
    SkeletonModule,
  ],
  templateUrl: './my-groups.component.html',
  styleUrl: './my-groups.component.scss',
})
export class MyGroupsComponent {
  protected readonly store = inject(FreeTimeService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  protected readonly longest = LONGEST_NAME;
  protected readonly returnHere = { returnTo: '/free-time' };
  protected readonly naming = signal(false);
  protected readonly adding = signal(false);
  protected newGroup = '';
  protected readonly deleting = signal(false);
  protected readonly busy = signal(false);

  protected readonly cards = computed(() =>
    (this.store.groups() ?? [])
      .filter(({ key }) => key)
      .map((group) => this.cardOf(group))
      .sort(
        (a, b) =>
          ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone) ||
          a.starts.localeCompare(b.starts)
      )
  );
  protected readonly locked = computed(() =>
    (this.store.groups() ?? []).filter(({ key }) => !key)
  );

  protected nameGroup(name: string) {
    this.newGroup = name.trim();
    if (this.store.isAdded()) void this.create();
    else this.adding.set(true);
  }

  protected create() {
    return this.attempt('The group was not made', async () => {
      const { url } = this.router;
      const { id, key } = await this.store.create(this.newGroup);
      if (this.router.url === url)
        await this.router.navigate(['/free-time', id], { fragment: key });
    });
  }

  protected leave({ id }: Group) {
    return this.attempt('You have not left the group', () =>
      this.store.leave(id)
    );
  }

  protected remove() {
    return this.attempt('Your timetable was not deleted', async () => {
      await this.store.remove();
      this.adding.set(false);
      this.deleting.set(false);
    });
  }

  private async attempt(problem: string, task: () => Promise<unknown>) {
    this.busy.set(true);
    try {
      await task();
    } catch {
      this.messages.add({
        severity: 'error',
        summary: problem,
        detail: 'Try again in a moment.',
      });
    } finally {
      this.busy.set(false);
    }
  }

  private cardOf(group: Group) {
    const { tone, next, without, names, unknown } = answerOf(
      group,
      this.store.now()
    );
    const friends = listText(names.slice(1));
    const { length } = names;
    let when = next
      ? whenText(next, this.store.today(), 'Free now')
      : 'No shared time';
    let who = `with ${friends}`;
    if (length === 1) {
      when = 'Only you so far';
      who = 'Send your friends the invite.';
    } else if (without)
      who =
        `without ${without}` +
        (unknown.length > 0 ? '' : `, no time suits all ${length}`);
    return {
      id: group.id,
      key: group.key,
      title: group.title?.name ?? 'Your group',
      tone: length === 1 ? 'none' : tone,
      starts: next
        ? `${next.date} ${String(next.span[0]).padStart(4, '0')}`
        : '',
      when,
      who,
    };
  }
}
