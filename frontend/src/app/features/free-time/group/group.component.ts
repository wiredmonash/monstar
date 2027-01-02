import { Location } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { map } from 'rxjs';
import { AddTimetableComponent } from '../add-timetable/add-timetable.component';
import { addDays, dateOf } from '../engine/days';
import { agoText, dateText } from '../engine/time-texts';
import { FreeTimeHeroComponent } from '../free-time-hero/free-time-hero.component';
import { FreeTimeService } from '../free-time.service';
import { GroupAnswer, Invite } from '../free-time.types';
import { GroupWeekComponent } from '../group-week/group-week.component';
import { answerOf, listText, whenText } from '../group-answer.helper';

function labelOf({ next, without, names }: GroupAnswer) {
  if (!next) return 'In the next seven days';
  if (without) return `Next time without ${without}`;
  const all = names.length === 2 ? 'both' : 'all';
  return next.now ? `You're ${all} free` : `Next time you're ${all} free`;
}

const IN_APP_BROWSER = /; wv\)|FBA[NV]|Instagram|MicroMessenger|Line\//;

const DEAD_ENDS = {
  gone: {
    title: 'This group is gone',
    text: 'Everyone left it, or nobody opened it for half a year.',
  },
  'cut off': {
    title: 'This link is cut off',
    text: 'The end of it is missing. Ask for the invite again.',
  },
  full: { title: 'This group is full', text: 'Ten people is the most.' },
};

@Component({
  selector: 'app-group',
  standalone: true,
  imports: [
    AddTimetableComponent,
    FreeTimeHeroComponent,
    GroupWeekComponent,
    RouterLink,
    SkeletonModule,
  ],
  templateUrl: './group.component.html',
  styleUrl: './group.component.scss',
})
export class GroupComponent {
  protected readonly store = inject(FreeTimeService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly route = inject(ActivatedRoute);
  private readonly cameFrom: { adding?: unknown } =
    inject(Location).getState() ?? {};

  private readonly id = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('groupId') ?? '')),
    { requireSync: true }
  );
  private readonly key = toSignal(this.route.fragment, { requireSync: true });
  private readonly ownGroup = computed(() =>
    this.store.groups()?.find(({ id }) => id === this.id())
  );
  protected readonly isVisitor = computed(() =>
    ['signedOut', 'deleted'].includes(this.store.save.status())
  );
  private readonly needsInvite = computed(
    () => this.isVisitor() || (!!this.store.groups() && !this.ownGroup()?.key)
  );

  protected readonly joined = computed(() => {
    const group = this.ownGroup();
    if (!group?.key) return null;
    const today = this.store.today();
    const answer = answerOf(group, this.store.now());
    const { next, week, names, unknown } = answer;
    const [{ date: first }] = week;
    return {
      ...answer,
      url: `${location.origin}/free-time/${group.id}#${group.key}`,
      title: group.title?.name ?? 'Your group',
      label: labelOf(answer),
      when: next ? whenText(next, today, 'Now') : 'No shared time',
      waitingFor: listText(unknown),
      starts: first > addDays(today, 7) ? dateText(first) : null,
      people: group.members.map(({ me, checkedAt }, i) => ({
        me,
        name: names[i],
        letter: Array.from(names[i])[0].toUpperCase(),
        checked: agoText(dateOf(new Date(checkedAt)), today),
      })),
    };
  });

  private readonly answer = signal<Invite | null>(null);
  protected readonly openInvite = computed(() => {
    const answer = this.answer();
    return typeof answer === 'string' ? null : answer;
  });
  protected readonly deadEnd = computed(() => {
    const answer = this.answer();
    if (typeof answer === 'string') return DEAD_ENDS[answer];
    return answer?.full && !this.ownGroup() ? DEAD_ENDS.full : null;
  });
  protected readonly failed = signal(false);

  protected readonly adding = signal(!!this.cameFrom.adding);
  protected readonly leaving = signal(false);
  protected readonly busy = signal(false);
  protected readonly isInApp = IN_APP_BROWSER.test(navigator.userAgent);

  constructor() {
    window.scrollTo({ top: 0, behavior: 'instant' });
    effect(
      () => {
        this.id();
        this.key();
        if (this.needsInvite() && !this.busy())
          untracked(() => void this.loadInvite());
      },
      { allowSignalWrites: true }
    );
  }

  protected get returnHere() {
    return { returnTo: this.router.url, adding: true };
  }

  protected async loadInvite() {
    this.failed.set(false);
    try {
      this.answer.set(await this.store.invite(this.id(), this.key() ?? ''));
    } catch {
      this.failed.set(true);
    }
  }

  protected start() {
    if (this.store.isAdded()) void this.join();
    else this.adding.set(true);
  }

  protected join() {
    return this.attempt('You have not joined yet', () =>
      this.store.join(this.id(), this.key() ?? '')
    );
  }

  protected leave() {
    return this.attempt('You have not left the group', async () => {
      const { url } = this.router;
      await this.store.leave(this.id());
      if (this.router.url === url)
        await this.router.navigateByUrl('/free-time', { replaceUrl: true });
    });
  }

  protected async sendInvite(url: string) {
    try {
      if (matchMedia('(pointer: coarse)').matches && 'share' in navigator)
        await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        this.messages.add({
          severity: 'success',
          summary: 'Invite link copied',
          detail: 'Paste it in your group chat.',
        });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.messages.add({
        severity: 'info',
        summary: 'Copy this link',
        detail: url,
        sticky: true,
      });
    }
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
}
