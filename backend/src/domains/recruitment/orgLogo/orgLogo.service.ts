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
    if (existing) {
      try {
        await destroyByUrl(existing.logoUrl, 'orgs');
      } catch (err) {
        console.error(
          `[OrgLogo] Error deleting old image from Cloudinary: ${getErrorMessage(err)}`
        );
      }
    }

    return await OrgLogoRepository.upsert(orgName, logoUrl);
  }

  static async deleteLogo(orgName: string) {
    const logo = await OrgLogoRepository.findByOrganisation(orgName);
    if (!logo) return null;

    // Delete from Cloudinary
    try {
      await destroyByUrl(logo.logoUrl, 'orgs');
    } catch (err) {
      console.error(
        `[OrgLogo] Error deleting image from Cloudinary: ${getErrorMessage(err)}`
      );
    }

    return await OrgLogoRepository.deleteByOrganisation(orgName);
  }
}

export default OrgLogoService;
