export type RemoteResourceDownloadStatus = 'not-downloaded' | 'downloaded' | 'update-available';

export type RemoteResourceDownloadStatusMap = Record<string, RemoteResourceDownloadStatus>;

export interface RemoteResourceDescriptor {
  relativePath: string;
  updatedAt?: string;
  size?: number;
  hash?: string;
  displayName?: string;
  family?: string;
  familyDisplayName?: string;
  weight?: number;
  style?: string;
}
