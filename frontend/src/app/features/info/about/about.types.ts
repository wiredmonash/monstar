export interface Contributor {
  login: string;
  name: string;
  contributions: number;
  work?: string;
}

export interface GitHubAccount {
  login: string;
  type: string;
  contributions: number;
}

export type SkyShape = 'milky-way' | 'galaxy' | 'constellation';

export interface Star {
  x: number;
  y: number;
}

export interface Drawing {
  shape: SkyShape;
  lines: string;
  dots: string[];
  dotSize: number;
  sparks: Star[];
}
