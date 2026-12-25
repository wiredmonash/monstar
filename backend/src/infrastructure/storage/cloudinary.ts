import {
  v2 as cloudinary, // Cloudinary library
  type UploadApiOptions,
  type UploadApiResponse,
} from 'cloudinary';
import type { StorageEngine } from 'multer';

// Configure Cloudinary with credentials from environment variables
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Multer storage engine that streams each file straight to Cloudinary, which
 * enforces `allowed_formats` and its own size limit and assigns the public id.
 */
const createStorage = (params: UploadApiOptions): StorageEngine => ({
  _handleFile(_req, file, callback) {
    // The promise turns a synchronous throw (missing credentials) into an error
    // response, and settles once when both the stream and Cloudinary fail.
    new Promise<UploadApiResponse>((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream(
        params,
        (error, result) => (result ? resolve(result) : reject(error))
      );
      upload.on('error', reject);
      // Give up on the upload when the client disconnects midway
      file.stream.on('error', (error) => upload.destroy(error)).pipe(upload);
    }).then(
      (result) =>
        callback(null, {
          path: result.secure_url,
          size: result.bytes,
          filename: result.public_id,
        }),
      callback
    );
  },

  _removeFile(_req, file, callback) {
    void cloudinary.uploader.destroy(
      file.filename,
      { invalidate: true },
      callback
    );
  },
});

// Create a new Cloudinary storage instance for Multer
const storage = createStorage({
  folder: 'user_avatars',
  allowed_formats: ['jpg', 'png', 'jpeg'],
  transformation: [
    {
      width: 300, // Crop width
      height: 300, // Crop height
      crop: 'fill', // Ensures the image fills the specified dimensions
      gravity: 'auto', // Uses the "center to subject" feature
      fetch_format: 'auto', // Automatically converts to WebP or the most efficient format
      quality: 'auto', // Adjusts qualtiy dynamically to balance file size and appearance
    },
  ],
});

// Create a Cloudinary storage instance for organisation logos
const orgStorage = createStorage({
  folder: 'orgs',
  allowed_formats: ['jpg', 'png', 'jpeg', 'svg', 'webp'],
  transformation: [
    {
      width: 200,
      height: 200,
      crop: 'fill',
      gravity: 'auto',
      fetch_format: 'auto',
      quality: 'auto',
    },
  ],
});

/**
 * Delete an uploaded image given its delivery URL and upload folder. The public
 * id is the folder plus the URL's filename without its extension.
 */
const destroyByUrl = (url: string, folder: 'user_avatars' | 'orgs') =>
  cloudinary.uploader.destroy(
    `${folder}/${url.split('/').pop()!.split('.')[0]}`
  );

export { storage, orgStorage, destroyByUrl };
