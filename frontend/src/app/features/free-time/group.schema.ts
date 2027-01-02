export interface IGroup {
  id: string;
  title: string;
  members: { me: boolean; data: string; checkedAt: string }[];
}

export interface IInvite {
  title: string;
  full: boolean;
}

export interface ICalendar {
  calendar: string;
}
