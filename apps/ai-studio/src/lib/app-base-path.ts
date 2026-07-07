const normalizedBasePath = (process.env.NEXT_PUBLIC_APP_BASE_PATH || "").replace(/\/+$/, "");

export const appBasePath = normalizedBasePath;

export function withAppBasePath(path: string) {
    return path.startsWith("/") ? `${appBasePath}${path}` : `${appBasePath}/${path}`;
}
