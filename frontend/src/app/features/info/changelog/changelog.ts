export interface ChangelogEntry {
  month?: number;
  monthStart?: number;
  monthEnd?: number;
  content: { [category: string]: string[] | undefined };
}

export interface ChangelogYear {
  year: number;
  entries: ChangelogEntry[];
}

export interface ChangelogData {
  records: ChangelogYear[];
}
