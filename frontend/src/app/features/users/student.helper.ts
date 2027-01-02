import { IUser } from './user.schema';

export const isStudent = ({ email }: IUser) =>
  email.endsWith('@student.monash.edu');
