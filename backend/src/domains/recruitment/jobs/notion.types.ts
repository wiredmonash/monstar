export type NotionSchema = Record<string, { type: string; name: string }>;

export type NotionText = [
  text: string,
  decorations?: [kind: string, detail?: { start_date?: string }][],
][];

export interface NotionBlock {
  id: string;
  type: string;
  collection_id: string;
  view_ids: string[];
  space_id: string;
  properties?: Record<string, NotionText>;
}

export interface NotionRecord<T> {
  value?: T & { value?: T };
}

export interface NotionPage {
  recordMap: {
    block: Record<string, NotionRecord<NotionBlock>>;
    collection: Record<string, NotionRecord<{ schema: NotionSchema }>>;
  };
}

export interface NotionRows extends NotionPage {
  result: {
    reducerResults: { collection_group_results: { blockIds: string[] } };
  };
}

export interface NotionMeta {
  collectionId: string;
  collectionViewId: string;
  spaceId: string;
  schema: NotionSchema;
}
