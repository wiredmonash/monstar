import { FACULTIES } from '../../enums';
import { Faculty } from '../new-units.types';

const NO_FACULTY: Faculty = {
  value: 'Other',
  label: 'Other',
  code: 'Other',
  tone: '#e4c9ff',
  shade: '#b57bff',
};

export const facultyOf = (school: string) =>
  FACULTIES.find(({ value }) => school === `Faculty of ${value}`) ?? NO_FACULTY;
