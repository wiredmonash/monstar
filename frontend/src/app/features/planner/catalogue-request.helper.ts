import { environment } from 'environments/environment';
import { ICatalogueResponse } from './engine/catalogue.schema';

let request: Promise<ICatalogueResponse> | undefined;

/**
 * Every unit's planning rules. The route asks for them while the page's code is
 * still on its way, so the page finds them loaded or half way there.
 */
export const requestCatalogue = () =>
  (request ??= fetch(`${environment.apiV2Url}/planning/units`)
    .then((response) => {
      if (!response.ok) throw new Error(`Units: ${response.status}`);
      return response.json();
    })
    .catch((error) => {
      request = undefined;
      throw error;
    }));
