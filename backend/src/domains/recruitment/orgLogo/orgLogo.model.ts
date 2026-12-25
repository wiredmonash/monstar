import mongoose, { Schema } from 'mongoose';

const orgLogoSchema = new Schema(
  {
    organisation: { type: String, required: true, unique: true },
    logoUrl: { type: String, required: true },
  },
  { timestamps: true }
);

const OrgLogo = mongoose.model('OrgLogo', orgLogoSchema);
export default OrgLogo;
