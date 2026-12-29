import { environment } from 'environments/environment';
import { ICatalogueResponse } from './engine/catalogue.schema';

const get = async (path: string) => {
  const response = await fetch(`${environment.apiV2Url}/planning/${path}`);
  if (!response.ok) throw new Error(`Units: ${response.status}`);
  return response.json();
};

let request: Promise<ICatalogueResponse> | undefined;

/**
 * Every unit's planning rules. The route asks for them while the page's code is
 * still on its way, so the page finds them loaded or half way there.
 */
export const requestCatalogue = () =>
  (request ??= get('units').catch((error) => {
    request = undefined;
    throw error;
  }));

/** The rules of a unit that are only text. The catalogue just says it has any. */
export const requestWrittenRules = (code: string): Promise<string[]> =>
  get(`units/${code}/written-rules`);
