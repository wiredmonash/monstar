import { environment } from 'environments/environment';
import { CatalogueResponse } from './engine/catalogue';

const get = async (path: string) => {
  const response = await fetch(`${environment.apiV2Url}/units/${path}`);
  if (!response.ok) throw new Error(`Units: ${response.status}`);
  return response.json();
};

let request: Promise<CatalogueResponse> | undefined;

/**
 * Every unit's planning rules. The route asks for them while the page's code is
 * still on its way, so the page finds them loaded or half way there.
 */
export const requestCatalogue = () =>
  (request ??= get('planner').catch((error) => {
    request = undefined;
    throw error;
  }));

/** The rules of a unit that are only text. The catalogue just says it has any. */
export const requestWrittenRules = (code: string): Promise<string[]> =>
  get(`planner/${code}/written-rules`);
