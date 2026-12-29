import { environment } from 'environments/environment';
import { ICatalogueResponse } from './engine/catalogue.schema';

const get = async (path: string) => {
  const response = await fetch(`${environment.apiV2Url}/planning/${path}`);
  if (!response.ok) throw new Error(`Units: ${response.status}`);
  return response.json();
};

let request: Promise<ICatalogueResponse> | undefined;

export const requestCatalogue = (): Promise<ICatalogueResponse> =>
  (request ??= get('units').catch((error) => {
    request = undefined;
    throw error;
  }));

export const requestWrittenRules = (code: string): Promise<string[]> =>
  get(`units/${code}/written-rules`);
