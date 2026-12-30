import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let client;

export function assertStorageConfigured() {
  storageConfig();
}

function storageConfig() {
  const { S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_ENDPOINT } = process.env;
  if (!S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY || !S3_ENDPOINT) {
    const error = new Error('Private object storage is not configured.');
    error.status = 503;
    throw error;
  }
  return { bucket: S3_BUCKET, endpoint: S3_ENDPOINT };
}

function getClient() {
  const { endpoint } = storageConfig();
  if (!client) {
    client = new S3Client({
      endpoint,
      region: process.env.S3_REGION || 'auto',
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY
      },
      forcePathStyle: false
    });
  }
  return client;
}

export async function saveManuscript(key, buffer, contentType) {
  const { bucket } = storageConfig();
  await getClient().send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentLength: buffer.length,
    ContentType: contentType
  }));
}

export async function removeManuscript(key) {
  const { bucket } = storageConfig();
  await getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function manuscriptDownloadUrl(key, filename) {
  const { bucket } = storageConfig();
  return getSignedUrl(getClient(), new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${filename.replace(/["\\]/g, '_')}"`
  }), { expiresIn: 60 });
}
