import type { Job } from './job.types';

const NOTION_API_BASE = 'https://www.notion.so/api/v3';
const NOTION_PAGE_ID = process.env.NOTION_PAGE_ID || null;

type NotionSchema = Record<string, { type: string; name: string }>;

type NotionText = [
  text: string,
  decorations?: [kind: string, detail?: { start_date?: string }][],
][];

interface NotionBlock {
  id: string;
  type: string;
  collection_id: string;
  view_ids: string[];
  space_id: string;
  properties?: Record<string, NotionText>;
}

interface NotionRecord<T> {
  value?: T & { value?: T };
}

interface NotionPage {
  recordMap: {
    block: Record<string, NotionRecord<NotionBlock>>;
    collection: Record<string, NotionRecord<{ schema: NotionSchema }>>;
  };
}

interface NotionRows extends NotionPage {
  result: {
    reducerResults: { collection_group_results: { blockIds: string[] } };
  };
}

interface NotionMeta {
  collectionId: string;
  collectionViewId: string;
  spaceId: string;
  schema: NotionSchema;
}

function toUUID(rawId: string) {
  if (rawId.includes('-')) return rawId;
  return `${rawId.slice(0, 8)}-${rawId.slice(8, 12)}-${rawId.slice(12, 16)}-${rawId.slice(16, 20)}-${rawId.slice(20)}`;
}

/**
 * Notion wraps some records once (`{ value }`) and others twice
 * (`{ value: { value, role } }`), and has moved records between the two.
 */
function _unwrap<T>(record?: NotionRecord<T>): T | undefined {
  return record?.value?.value ?? record?.value;
}

function _extractText(prop?: NotionText) {
  if (!prop) return '';
  return prop.map((segment) => segment[0]).join('');
}

function _extractSelect(prop?: NotionText) {
  if (!prop) return null;
  return prop[0][0] ?? null;
}

function _extractMultiSelect(prop?: NotionText) {
  if (!prop) return [];
  const raw = prop[0][0];
  return raw ? raw.split(',').map((s) => s.trim()) : [];
}

function _extractDate(prop?: NotionText) {
  return prop?.[0]?.[1]?.[0]?.[1]?.start_date ?? null;
}

class NotionProvider {
  static PAGE_ID = NOTION_PAGE_ID;

  static _cachedMeta: NotionMeta | null = null;

  /* ----------------------------- API Endpoints ----------------------------- */

  static async _post<T>(endpoint: string, body: unknown): Promise<T> {
    const response = await fetch(`${NOTION_API_BASE}/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Notion answers 403 to Node's default `node` user agent
        'User-Agent': 'monstar',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`Notion ${endpoint} failed with ${response.status}`);
    return (await response.json()) as T;
  }

  static async _loadPageChunk(pageId: string) {
    return await this._post<NotionPage>('loadPageChunk', {
      pageId: toUUID(pageId),
      limit: 50,
      chunkNumber: 0,
      cursor: { stack: [] },
      verticalColumns: false,
    });
  }

  static async _queryCollection(
    collectionId: string,
    collectionViewId: string,
    spaceId: string,
    limit = 999
  ) {
    return await this._post<NotionRows>('queryCollection', {
      collection: { id: collectionId, spaceId },
      collectionView: { id: collectionViewId, spaceId },
      loader: {
        type: 'reducer',
        reducers: {
          collection_group_results: {
            type: 'results',
            limit,
          },
        },
        searchQuery: '',
        userTimeZone: 'UTC',
      },
    });
  }

  /* ----------------------------- Metadata Cache ---------------------------- */

  static async _getOrLoadMeta(pageId: string): Promise<NotionMeta> {
    if (this._cachedMeta) return this._cachedMeta;

    const pageData = await this._loadPageChunk(pageId);
    const { block, collection } = pageData.recordMap;

    const cvBlock = Object.values(block)
      .map(_unwrap)
      .find((b) => b?.type === 'collection_view');

    if (!cvBlock) {
      throw new Error('No collection_view block found on this Notion page');
    }

    const collectionId = cvBlock.collection_id;
    const collectionViewId = cvBlock.view_ids[0];
    const spaceId = cvBlock.space_id;
    const schema = _unwrap(collection[collectionId])?.schema;

    if (!schema) {
      throw new Error(`No schema found for Notion collection ${collectionId}`);
    }

    this._cachedMeta = { collectionId, collectionViewId, spaceId, schema };
    return this._cachedMeta;
  }

  /* ------------------------------ Row Parsing ------------------------------ */

  static _parseRow(
    block: NotionRecord<NotionBlock> | undefined,
    schema: NotionSchema
  ): Job {
    const { id: notionId, properties: props = {} } = _unwrap(block) ?? {};

    const row = { notionId } as Job;

    for (const [key, def] of Object.entries(schema)) {
      const raw = props[key];

      switch (def.type) {
        case 'status':
        case 'select':
        case 'url':
          row[def.name] = _extractSelect(raw);
          break;
        case 'multi_select':
          row[def.name] = _extractMultiSelect(raw);
          break;
        case 'date':
          row[def.name] = _extractDate(raw);
          break;
        default:
          row[def.name] = _extractText(raw);
      }
    }

    return row;
  }

  /* ------------------------------- Public API ------------------------------ */

  /**
   * Fetch all rows from the Notion database page
   */
  static async fetchDatabase(
    pageId: string | null = this.PAGE_ID
  ): Promise<Job[]> {
    if (!pageId) {
      console.warn('NOTION_PAGE_ID not configured, skipping Notion fetch');
      return [];
    }

    const { collectionId, collectionViewId, spaceId, schema } =
      await this._getOrLoadMeta(pageId);

    const queryData = await this._queryCollection(
      collectionId,
      collectionViewId,
      spaceId
    );

    const { blockIds } =
      queryData.result.reducerResults.collection_group_results;
    const blocks = queryData.recordMap.block;

    return blockIds.map((blockId: string) =>
      this._parseRow(blocks[blockId], schema)
    );
  }

  /**
   * Clear the cached metadata
   */
  static clearMetaCache() {
    this._cachedMeta = null;
  }
}

export default NotionProvider;
