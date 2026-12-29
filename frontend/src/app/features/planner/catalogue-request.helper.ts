import { environment } from 'environments/environment';
import { ICatalogueResponse } from './engine/catalogue.schema';

let request: Promise<ICatalogueResponse> | undefined;

export const requestCatalogue = (): Promise<ICatalogueResponse> =>
  (request ??= fetch(`${environment.apiV2Url}/planning/units`)
    .then((response) => {
      if (!response.ok) throw new Error(`Units: ${response.status}`);
      return response.json();
    })
    .catch((error) => {
      request = undefined;
      throw error;
    }));
