import {
  v2 as cloudinary,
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

const createStorage = (params: UploadApiOptions): StorageEngine => ({
  _handleFile(_req, file, callback) {
    new Promise<UploadApiResponse>((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream(
        params,
        (error, result) => (result ? resolve(result) : reject(error))
      );
      upload.on('error', reject);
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

/**
 * Delete an uploaded image given its delivery URL and upload folder. The public
 * id is the folder plus the URL's filename without its extension.
 */
const destroyByUrl = (url: string, folder: 'user_avatars') =>
  cloudinary.uploader.destroy(
    `${folder}/${url.split('/').pop()!.split('.')[0]}`
  );

export { storage, destroyByUrl };
