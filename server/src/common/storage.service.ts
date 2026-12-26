// Where webcam snapshots are stored: Cloudinary when it is set up in .env, otherwise the server's
// own "uploads" folder (so the project also works on a laptop without a Cloudinary account).
import { Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { randomUUID } from 'crypto';
import { Request } from 'express';
import * as fs from 'fs';
import * as path from 'path';

export const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

function cloudinaryReady() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

@Injectable()
export class StorageService {
  // image = data URL "data:image/jpeg;base64,..." -> { url, storageId }
  async saveImage(image: string, req: Request) {
    if (cloudinaryReady()) {
      configureCloudinary();
      const uploaded = await cloudinary.uploader.upload(image, { folder: 'examguard' });
      return { url: uploaded.secure_url, storageId: `cloudinary:${uploaded.public_id}` };
    }

    const extension = image.startsWith('data:image/png') ? 'png' : 'jpg';
    const fileName = `${randomUUID()}.${extension}`;
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, fileName), Buffer.from(image.split(',')[1], 'base64'));
    const host = `${req.protocol}://${req.get('host')}`;
    return { url: `${host}/uploads/${fileName}`, storageId: `local:${fileName}` };
  }

  async deleteImage(storageId: string | null) {
    if (!storageId) return;
    try {
      if (storageId.startsWith('cloudinary:') && cloudinaryReady()) {
        configureCloudinary();
        await cloudinary.uploader.destroy(storageId.slice('cloudinary:'.length));
      } else if (storageId.startsWith('local:')) {
        const file = path.join(UPLOADS_DIR, path.basename(storageId.slice('local:'.length)));
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    } catch (err) {
      console.log('Could not delete snapshot:', err.message);
    }
  }
}
