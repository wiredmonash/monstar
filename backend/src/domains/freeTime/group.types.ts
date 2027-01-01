import type { InferSchemaType } from 'mongoose';

import type Group from './group.model';

export type IGroup = InferSchemaType<(typeof Group)['schema']>;
