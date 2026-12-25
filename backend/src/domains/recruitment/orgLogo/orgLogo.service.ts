import { destroyByUrl } from '@infrastructure/storage/cloudinary';
import { getErrorMessage } from '@shared/utilities/getErrorMessage';

import OrgLogoRepository from './orgLogo.repository';

class OrgLogoService {
  static async getAll() {
    return await OrgLogoRepository.findAll();
  }

  static async uploadLogo(orgName: string, logoUrl: string) {
    // Delete old Cloudinary image if one already exists
    const existing = await OrgLogoRepository.findByOrganisation(orgName);
    if (existing) await this.deleteImage(existing.logoUrl);

    return await OrgLogoRepository.upsert(orgName, logoUrl);
  }

  static async deleteLogo(orgName: string) {
    const logo = await OrgLogoRepository.findByOrganisation(orgName);
    if (!logo) return null;

    await this.deleteImage(logo.logoUrl);

    return await OrgLogoRepository.deleteByOrganisation(orgName);
  }

  /**
   * Delete an uploaded logo from Cloudinary. A failure is only logged, so it
   * does not fail the request.
   */
  static async deleteImage(logoUrl: string) {
    try {
      await destroyByUrl(logoUrl, 'orgs');
    } catch (err) {
      console.error(
        `[OrgLogo] Error deleting image from Cloudinary: ${getErrorMessage(err)}`
      );
    }
  }
}

export default OrgLogoService;
